// Quality gate for the exercise bank. Run: npm run bank:gate -w api [-- <bank dir>]   (see README.md)
// The folder name is the subject slug; without an argument every subject is checked.
// Checks: schema, unique slugs, objective keys exist in the roadmap, level mix, near-duplicates, out-of-syllabus terms,
// and a sympy re-derivation of every answer key (verify.py). Exits 1 on any error.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { bankFile, type BankExercise } from '@ai-tutor/content-schema';
import {
  DUP_THRESHOLD,
  grams,
  outOfSyllabus,
  similarity,
  textOf,
  verifyAnswers,
  type SyllabusRule,
} from '../../../../content/pipeline/lib.ts'; // shared with the content pipeline

const here = import.meta.dirname;
if (!process.argv[2]) {
  const subjects = readdirSync(here).filter((n) => statSync(path.join(here, n)).isDirectory());
  const failed = subjects.filter((s) => {
    console.log(`\n== ${s}`);
    const args = [import.meta.filename, path.join(here, s)];
    return spawnSync(process.execPath, args, { stdio: 'inherit' }).status !== 0;
  });
  console.log(failed.length ? `\nFAILED: ${failed.join(', ')}` : '\nall subjects passed');
  process.exit(failed.length ? 1 : 0);
}
const dir = path.resolve(process.argv[2]);
const TARGET: Record<string, number> = { A: 0, B: 30, G: 40, D: 30 };
const MIX_TOLERANCE = 5; // percentage points
const errors: string[] = [];
const err = (id: string, m: string) => errors.push(`${id}: ${m}`);

const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = path.join(d, n);
    return statSync(p).isDirectory() ? walk(p) : /^s\d.*\.json$/.test(n) ? [p] : [];
  });

// roadmap objective keys
const trees = JSON.parse(readFileSync(path.join(here, '../curriculum/trees.json'), 'utf8'));
const keys = new Set<string>();
for (const c of trees[path.basename(dir)].chapters)
  for (const s of c.sections)
    for (const t of s.topics)
      if (typeof t !== 'string') for (const o of t.objectives) keys.add(o.key);
const rules = path.join(dir, 'syllabus.json'); // optional: out-of-syllabus terms per chapter
const syllabus: Record<string, SyllabusRule[]> = existsSync(rules)
  ? JSON.parse(readFileSync(rules, 'utf8'))
  : {};

type Item = { ex: BankExercise; chapter: string; section: string };
const items: Item[] = [];
for (const f of walk(dir)) {
  const p = bankFile.safeParse(JSON.parse(readFileSync(f, 'utf8')));
  if (!p.success) {
    err(
      path.relative(dir, f),
      'schema: ' + p.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; '),
    );
    continue;
  }
  for (const ex of p.data.exercises)
    items.push({ ex, chapter: p.data.chapter, section: p.data.section });
}

const seen = new Set<string>();
for (const { ex, chapter } of items) {
  if (seen.has(ex.slug)) err(ex.slug, 'duplicate slug');
  seen.add(ex.slug);
  for (const k of ex.objectives) {
    if (!keys.has(k)) err(ex.slug, `unknown objective ${k}`);
  }
  for (const { pattern, why } of outOfSyllabus(ex, syllabus[chapter] ?? []))
    err(ex.slug, `out of syllabus (${why}): /${pattern}/`);
  if (ex.solution.steps.length < 2) err(ex.slug, 'solution needs at least 2 steps');
  if (!ex.solution.hint) err(ex.slug, 'solution needs a hint');
  const kinds = Object.values(ex.body.answers).map((a) => a.kind);
  if (kinds.length < 3) err(ex.slug, 'an exam problem has at least 3 linked questions');
  if (kinds.includes('true_false')) err(ex.slug, 'no true/false questions');
}

// level mix
const count: Record<string, number> = { A: 0, B: 0, G: 0, D: 0 };
for (const { ex } of items) count[ex.level]++;
const mix = Object.fromEntries(
  Object.entries(count).map(([k, n]) => [k, items.length ? (100 * n) / items.length : 0]),
);
for (const k of Object.keys(TARGET))
  if (Math.abs(mix[k] - TARGET[k]) > MIX_TOLERANCE)
    err('mix', `Θέμα ${k} is ${mix[k].toFixed(1)}%, target ${TARGET[k]}% ±${MIX_TOLERANCE}`);

// near-duplicates: Jaccard of word bigrams over the normalised statement
const g = items.map(({ ex }) => grams(textOf(ex)));
for (let i = 0; i < items.length; i++)
  for (let j = i + 1; j < items.length; j++) {
    const sim = similarity(g[i], g[j]);
    if (sim >= DUP_THRESHOLD)
      err(items[i].ex.slug, `near-duplicate of ${items[j].ex.slug} (${sim.toFixed(2)})`);
  }

// sympy re-derivation
const { results, error } = verifyAnswers(items.map((i) => i.ex));
if (error) err('sympy', error);
for (const x of results) if (x.status === 'fail') err(`${x.slug}/${x.ref}`, x.msg);
const unchecked = results.filter((x) => x.status === 'unchecked');
const supportOnly = items.filter(({ ex }) =>
  Object.values(ex.checks).some((c) => !('py' in c) && 'support' in c),
).length;

const bySection: Record<string, number> = {};
for (const { section } of items) bySection[section] = (bySection[section] ?? 0) + 1;
console.log(`exercises: ${items.length}`);
console.log(
  'per level: ' +
    Object.keys(TARGET)
      .map((k) => `Θέμα ${k} ${count[k]} (${mix[k].toFixed(1)}%, target ${TARGET[k]}%)`)
      .join(', '),
);
console.log(
  'per §: ' +
    Object.entries(bySection)
      .sort()
      .map(([s, n]) => `${s}:${n}`)
      .join(' '),
);
console.log(
  `answers: ${results.length}, sympy-verified ${results.filter((x) => x.status === 'ok').length}, unchecked ${unchecked.length} (exercises with support-only proof parts: ${supportOnly})`,
);
for (const x of unchecked) console.log(`  unchecked ${x.slug}/${x.ref}: ${x.msg}`);
console.log(
  errors.length
    ? `ERRORS (${errors.length}):\n` + errors.map((e) => '  ' + e).join('\n')
    : 'errors: 0',
);
process.exit(errors.length ? 1 : 0);
