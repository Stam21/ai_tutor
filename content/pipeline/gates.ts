// Pipeline gates 1, 2, 3 and 7a (no model calls). Each returns { gate, pass, reason }.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { bankFile, type BankExercise } from '@ai-tutor/content-schema';
import {
  DUP_THRESHOLD,
  grams,
  outOfSyllabus,
  similarity,
  textOf,
  type SyllabusRule,
  type VerifyResult,
} from './lib.ts';
import type { Syllabus, Tree } from './roadmap.ts';

export type GateResult = { gate: string; pass: boolean; reason: string };
export type Item = { ex: BankExercise; chapter: string; section: string; file: string };
export type Blueprint = {
  subject: string;
  fek: string;
  themata: Record<string, { marks: number | null; kinds: string[]; maxWords?: number }>;
};
const res = (gate: string, problems: string[], ok = 'ok'): GateResult => ({
  gate,
  pass: !problems.length,
  reason: problems.length ? problems.join('; ') : ok,
});

const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = path.join(d, n);
    return statSync(p).isDirectory() ? walk(p) : /^s\d.*\.json$/.test(n) ? [p] : [];
  });

/** Files that fail the schema produce `fileErrors`; those items never enter a batch, so they can never reach `review`. */
export function loadBatch(dir: string): { items: Item[]; fileErrors: string[] } {
  const items: Item[] = [];
  const fileErrors: string[] = [];
  for (const f of walk(dir)) {
    const p = bankFile.safeParse(JSON.parse(readFileSync(f, 'utf8')));
    const rel = path.relative(dir, f);
    if (!p.success)
      fileErrors.push(
        `${rel}: schema: ` +
          p.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; '),
      );
    else
      for (const ex of p.data.exercises)
        items.push({ ex, chapter: p.data.chapter, section: p.data.section, file: rel });
  }
  return { items, fileErrors };
}

export const objectiveKeys = (tree: Tree) =>
  new Set(
    tree.chapters.flatMap((c) =>
      c.sections.flatMap((s) =>
        s.topics.flatMap((t) => (typeof t === 'string' ? [] : t.objectives.map((o) => o.key))),
      ),
    ),
  );

/** Gate 1: tagged with an included § of the ύλη; no out-of-ύλη term. */
export function gate1Syllabus(it: Item, syl: Syllabus, rules: SyllabusRule[]): GateResult {
  const s = syl.sections.find((x) => x.id === it.section);
  const p: string[] = [];
  if (!s) p.push(`§${it.section} is not in the ${syl.subject} syllabus`);
  else if (s.status !== 'included') p.push(`§${it.section} is ${s.status}`);
  for (const { pattern, why } of outOfSyllabus(it.ex, rules))
    p.push(`out of syllabus (${why}): /${pattern}/`);
  return res('1-syllabus', p);
}

/** Gate 2: objective keys exist, ≥2 solution steps, θέμα and answer kinds allowed by the blueprint, word limit. */
export function gate2Format(it: Item, bp: Blueprint, keys: Set<string>): GateResult {
  const { ex } = it;
  const p: string[] = [];
  for (const k of ex.objectives) if (!keys.has(k)) p.push(`unknown objective ${k}`);
  if (ex.solution.steps.length < 2) p.push('solution needs at least 2 steps');
  const th = bp.themata[ex.level];
  if (!th) p.push(`blueprint has no Θέμα ${ex.level}`);
  else
    for (const [ref, a] of Object.entries(ex.body.answers)) {
      if (!th.kinds.includes(a.kind))
        p.push(`${ref}: answer kind ${a.kind} not allowed in Θέμα ${ex.level}`);
      if (a.kind === 'free_text' && th.maxWords && a.modelAnswer.split(/\s+/).length > th.maxWords)
        p.push(`${ref}: model answer over ${th.maxWords} words`);
    }
  return res('2-format', p);
}

/** Gate 3: sympy re-derivation (verify.py output for this item). unchecked answers pass but are named in the reason. */
export function gate3Correct(slug: string, results: VerifyResult[], error?: string): GateResult {
  if (error) return { gate: '3-correctness', pass: false, reason: error };
  const mine = results.filter((r) => r.slug === slug);
  const bad = mine.filter((r) => r.status === 'fail').map((r) => `${r.ref}: ${r.msg}`);
  const unchecked = mine.filter((r) => r.status === 'unchecked').map((r) => r.ref);
  return res(
    '3-correctness',
    bad,
    `${mine.filter((r) => r.status === 'ok').length} verified` +
      (unchecked.length ? `, unchecked (human check): ${unchecked.join(',')}` : ''),
  );
}

/** Gate 7a: slug unique, no near-duplicate of an earlier batch item or of any known bank item. */
export function gate7Duplicates(items: Item[], known: BankExercise[] = []): GateResult[] {
  const bg = items.map((i) => grams(textOf(i.ex)));
  const kg = known.map((k) => grams(textOf(k)));
  return items.map((it, i) => {
    const p: string[] = [];
    for (let j = 0; j < i; j++) {
      if (items[j].ex.slug === it.ex.slug) p.push(`duplicate slug of ${items[j].ex.slug}`);
      const sim = similarity(bg[i], bg[j]);
      if (sim >= DUP_THRESHOLD) p.push(`near-duplicate of ${items[j].ex.slug} (${sim.toFixed(2)})`);
    }
    known.forEach((k, j) => {
      const sim = similarity(bg[i], kg[j]);
      if (k.slug === it.ex.slug) p.push(`duplicate slug of bank item ${k.slug}`);
      else if (sim >= DUP_THRESHOLD)
        p.push(`near-duplicate of bank item ${k.slug} (${sim.toFixed(2)})`);
    });
    return res('7a-originality', p);
  });
}
