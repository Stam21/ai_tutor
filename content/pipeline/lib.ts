// Shared by the S04-T39 bank gate (apps/api/seed/bank/gate.ts) and the content pipeline gates: text helpers,
// near-duplicate similarity, out-of-syllabus patterns and the sympy re-derivation (verify.py).
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import type { BankExercise } from '@ai-tutor/content-schema';

export const DUP_THRESHOLD = 0.7;
export type SyllabusRule = { pattern: string; why: string };
export type VerifyResult = { slug: string; ref: string; status: string; msg: string };

export const textOf = (ex: BankExercise) =>
  [
    ...ex.body.blocks.map((b) =>
      b.type === 'text' ? b.markdown : b.type === 'part' ? b.prompt : '',
    ),
    ...Object.values(ex.body.answers).flatMap((a) => ('options' in a ? a.options : [])),
  ].join(' ');
export const solText = (ex: BankExercise) => ex.solution.steps.map((s) => s.markdown).join(' ');

export const outOfSyllabus = (ex: BankExercise, rules: SyllabusRule[]) =>
  rules.filter(({ pattern }) => new RegExp(pattern, 'iu').test(textOf(ex) + ' ' + solText(ex)));

// near-duplicates: Jaccard of word bigrams over the normalised statement
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[$\\{}]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
export const grams = (s: string) => {
  const w = norm(s);
  return new Set(w.slice(1).map((x, i) => `${w[i]} ${x}`));
};
export const similarity = (a: Set<string>, b: Set<string>) => {
  const inter = [...a].filter((x) => b.has(x)).length;
  return inter / (a.size + b.size - inter || 1);
};

/** sympy re-derivation of every answer key. `error` is set when verify.py itself cannot run. */
export function verifyAnswers(
  exs: BankExercise[],
  py = process.env.PYTHON ?? 'python3',
): { results: VerifyResult[]; error?: string } {
  const payload = exs.map((ex) => ({
    slug: ex.slug,
    defs: ex.defs,
    answers: Object.fromEntries(
      Object.entries(ex.body.answers).map(([r, spec]) => [r, { spec, check: ex.checks[r] }]),
    ),
  }));
  const script = path.resolve(import.meta.dirname, '../../apps/api/seed/bank/verify.py');
  const r = spawnSync(py, [script], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
    maxBuffer: 1 << 26,
  });
  if (r.status !== 0)
    return {
      results: [],
      error: `verify.py failed (is sympy installed for ${py}? pip install -r apps/math-grader/requirements.txt): ${r.stderr.slice(-400)}`,
    };
  return { results: JSON.parse(r.stdout) };
}
