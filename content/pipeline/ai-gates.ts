// Gates 5 (multi-solver agreement) and 8 (difficulty band). They call models through the injected ModelClient;
// no real API is called anywhere in this repo yet (needs an API key and teacher anchors from the owner).
import type { AnswerSpec, BankExercise } from '@ai-tutor/content-schema';
import type { GateResult } from './gates.ts';

/** One independent solve of the exercise by `model`: final answer per answer ref, as text (mcq: option index, true_false: "true"/"false",
 *  multi_select: indexes joined by ",", numeric: the number, expression: the expression). */
export interface ModelClient {
  solve(ex: BankExercise, model: string, sample: number): Promise<Record<string, string>>;
}
export type Band = 'A' | 'B' | 'G' | 'D';
/** Solve rates measured on a teacher-labelled item of known band. */
export type Anchor = { id: string; band: Band; weak: number; strong: number };
export type LlmConfig = {
  client: ModelClient;
  solvers: string[];
  weak: string[];
  strong: string[];
  samples: number;
  anchors: Anchor[];
};

const objective = (a: AnswerSpec) =>
  ['mcq', 'multi_select', 'true_false', 'numeric', 'expression'].includes(a.kind);
const squash = (s: string) => s.replace(/\\left|\\right|\\,|\s+/g, '');
// shortcut: expressions compared as normalised text, not symbolically; upgrade to a sympy equivalence call when real solvers answer in free form.
export function matchesKey(a: AnswerSpec, ans: string | undefined): boolean {
  if (ans === undefined) return false;
  switch (a.kind) {
    case 'mcq':
      return ans.trim() === String(a.correct);
    case 'multi_select':
      return (
        ans
          .split(',')
          .map((x) => x.trim())
          .sort()
          .join() === a.correct.map(String).sort().join()
      );
    case 'true_false':
      return ans.trim().toLowerCase() === String(a.correct);
    case 'numeric':
      return Math.abs(Number(ans) - a.value) <= Math.max(a.tolerance, 1e-9);
    case 'expression':
      return squash(ans) === squash(a.expected);
    default:
      return false;
  }
}
const allCorrect = (ex: BankExercise, got: Record<string, string>) =>
  Object.entries(ex.body.answers)
    .filter(([, a]) => objective(a))
    .every(([r, a]) => matchesKey(a, got[r]));

/** Haladyna item-writing rules we can check mechanically for mcq: 3-5 options, distinct, no "all/none of the above", key not conspicuously longest. */
export function distractorIssues(a: AnswerSpec): string[] {
  if (a.kind !== 'mcq') return [];
  const o = a.options.map((x) => x.trim());
  const p: string[] = [];
  if (o.length < 3 || o.length > 5) p.push(`${o.length} options (use 3-5)`);
  if (new Set(o.map((x) => x.toLowerCase())).size !== o.length) p.push('duplicate options');
  if (
    o.some((x) =>
      /όλες οι παραπάνω|όλα τα παραπάνω|καμία από τις παραπάνω|κανένα από τα παραπάνω|all of the above|none of the above/iu.test(
        x,
      ),
    )
  )
    p.push('"all/none of the above" option');
  const key = o[a.correct]?.length ?? 0;
  if (o.length > 2 && o.every((x, i) => i === a.correct || key > 1.5 * x.length) && key > 20)
    p.push('correct option is conspicuously the longest');
  return p;
}

/** Gate 5: ≥3 independent solvers (distinct models) all agree with the key; mcq distractor rules; items without an objective key are n/a. */
export async function gate5Agreement(
  ex: BankExercise,
  cfg: LlmConfig | undefined,
): Promise<GateResult> {
  const gate = '5-multi-solver';
  const p = Object.entries(ex.body.answers).flatMap(([r, a]) =>
    distractorIssues(a).map((i) => `${r}: ${i}`),
  );
  if (!Object.values(ex.body.answers).some(objective))
    return {
      gate,
      pass: !p.length,
      reason: p.join('; ') || 'n/a: no objective answer (human sampling covers it)',
    };
  if (!cfg)
    return { gate, pass: false, reason: 'not run: no model client configured (needs an API key)' };
  if (new Set(cfg.solvers).size < 3)
    return { gate, pass: false, reason: 'needs at least 3 distinct solver models' };
  const runs = await Promise.all(
    cfg.solvers.map(async (m) => ({ m, ok: allCorrect(ex, await cfg.client.solve(ex, m, 0)) })),
  );
  for (const r of runs) if (!r.ok) p.push(`solver ${r.m} disagrees with the key`);
  return {
    gate,
    pass: !p.length,
    reason: p.join('; ') || `${runs.length}/${runs.length} solvers agree with the key`,
  };
}

/** Gate 8: estimate the band from solve rates (weak and strong tiers) by the nearest anchor-band centroid; must equal the item's level. */
export async function gate8Difficulty(
  ex: BankExercise,
  cfg: LlmConfig | undefined,
): Promise<GateResult> {
  const gate = '8-difficulty';
  if (!cfg)
    return { gate, pass: false, reason: 'not run: no model client configured (needs an API key)' };
  if (!cfg.anchors.length)
    return {
      gate,
      pass: false,
      reason: 'not run: no teacher-labelled anchor items for this subject',
    };
  const rate = async (models: string[]) => {
    const runs = models.flatMap((m) =>
      Array.from({ length: cfg.samples }, (_, s) =>
        cfg.client.solve(ex, m, s).then((g) => allCorrect(ex, g)),
      ),
    );
    const ok = await Promise.all(runs);
    return ok.filter(Boolean).length / (ok.length || 1);
  };
  const [weak, strong] = [await rate(cfg.weak), await rate(cfg.strong)];
  const centroid = (b: Band) => {
    const a = cfg.anchors.filter((x) => x.band === b);
    return a.length
      ? {
          weak: a.reduce((s, x) => s + x.weak, 0) / a.length,
          strong: a.reduce((s, x) => s + x.strong, 0) / a.length,
        }
      : undefined;
  };
  const dist = (['A', 'B', 'G', 'D'] as Band[]).flatMap((b) => {
    const c = centroid(b);
    return c ? [{ b, d: Math.hypot(c.weak - weak, c.strong - strong) }] : [];
  });
  const band = dist.sort((x, y) => x.d - y.d)[0].b;
  return {
    gate,
    pass: band === ex.level,
    reason: `weak ${weak.toFixed(2)}, strong ${strong.toFixed(2)} -> band ${band}, item is Θέμα ${ex.level}`,
  };
}
