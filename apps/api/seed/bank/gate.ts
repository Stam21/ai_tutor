// Quality gate for the exercise bank. Run: npm run bank:gate -w api [-- <bank dir>]   (see README.md)
// Checks: schema, unique slugs, objective keys exist in the roadmap, level mix, near-duplicates, out-of-syllabus terms,
// and a sympy re-derivation of every answer key (verify.py). Exits 1 on any error.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { bankFile, type BankExercise } from '@ai-tutor/content-schema';

const here = import.meta.dirname;
const dir = path.resolve(process.argv[2] ?? path.join(here, 'math'));
const TARGET: Record<string, number> = { A: 15, B: 30, G: 35, D: 20 };
const MIX_TOLERANCE = 5; // percentage points
const DUP_THRESHOLD = 0.7;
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
for (const c of trees.math.chapters)
  for (const s of c.sections)
    for (const t of s.topics)
      if (typeof t !== 'string') for (const o of t.objectives) keys.add(o.key);
const syllabus: Record<string, { pattern: string; why: string }[]> = JSON.parse(
  readFileSync(path.join(dir, 'syllabus.json'), 'utf8'),
);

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
const textOf = (ex: BankExercise) =>
  [
    ...ex.body.blocks.map((b) =>
      b.type === 'text' ? b.markdown : b.type === 'part' ? b.prompt : '',
    ),
    ...Object.values(ex.body.answers).flatMap((a) => ('options' in a ? a.options : [])),
  ].join(' ');
const solText = (ex: BankExercise) => ex.solution.steps.map((s) => s.markdown).join(' ');

for (const { ex, chapter } of items) {
  if (seen.has(ex.slug)) err(ex.slug, 'duplicate slug');
  seen.add(ex.slug);
  for (const k of ex.objectives) {
    if (!keys.has(k)) err(ex.slug, `unknown objective ${k}`);
  }
  for (const { pattern, why } of syllabus[chapter] ?? []) {
    if (new RegExp(pattern, 'iu').test(textOf(ex) + ' ' + solText(ex)))
      err(ex.slug, `out of syllabus (${why}): /${pattern}/`);
  }
  if (ex.solution.steps.length < 2) err(ex.slug, 'solution needs at least 2 steps');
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
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[$\\{}]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
const grams = (s: string) => {
  const w = norm(s);
  return new Set(w.slice(1).map((x, i) => `${w[i]} ${x}`));
};
const g = items.map(({ ex }) => grams(textOf(ex)));
for (let i = 0; i < items.length; i++)
  for (let j = i + 1; j < items.length; j++) {
    const inter = [...g[i]].filter((x) => g[j].has(x)).length;
    const sim = inter / (g[i].size + g[j].size - inter || 1);
    if (sim >= DUP_THRESHOLD)
      err(items[i].ex.slug, `near-duplicate of ${items[j].ex.slug} (${sim.toFixed(2)})`);
  }

// sympy re-derivation
const py = process.env.PYTHON ?? 'python3';
const payload = items.map(({ ex }) => ({
  slug: ex.slug,
  defs: ex.defs,
  answers: Object.fromEntries(
    Object.entries(ex.body.answers).map(([r, spec]) => [r, { spec, check: ex.checks[r] }]),
  ),
}));
const r = spawnSync(py, [path.join(here, 'verify.py')], {
  input: JSON.stringify(payload),
  encoding: 'utf8',
  maxBuffer: 1 << 26,
});
let results: { slug: string; ref: string; status: string; msg: string }[] = [];
if (r.status !== 0)
  err(
    'sympy',
    `verify.py failed (is sympy installed for ${py}? pip install -r apps/math-grader/requirements.txt): ${r.stderr.slice(-400)}`,
  );
else results = JSON.parse(r.stdout);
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
