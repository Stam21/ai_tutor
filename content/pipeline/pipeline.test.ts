import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { BankExercise } from '@ai-tutor/content-schema';
import {
  distractorIssues,
  gate5Agreement,
  gate8Difficulty,
  type LlmConfig,
  type ModelClient,
} from './ai-gates.ts';
import { runPipeline, writeReports } from './run.ts';

const bank = path.resolve(import.meta.dirname, '../../apps/api/seed/bank/math');
const py = process.env.PYTHON ?? 'python3';
const hasSympy = spawnSync(py, ['-c', 'import sympy']).status === 0; // CI's unit job has no sympy; run with PYTHON=<venv>/bin/python
/** Small item for the gates only: true_false, Θέμα Α, § 1.1. The real bank has no items this easy. */
const base: BankExercise = {
  slug: 'mg-1-1-01',
  title: 'Ανίσωση με απόλυτο: σωστό ή λάθος',
  level: 'A',
  difficulty: 1,
  objectives: ['1.1.1', '1.1.2'],
  body: {
    blocks: [
      { type: 'text', markdown: 'Θεωρούμε την ανίσωση $|2x-1|\\le 5$, $x\\in\\mathbb{R}$.' },
      {
        type: 'part',
        label: 'α',
        prompt: 'Το σύνολο λύσεών της είναι το διάστημα $[-2,3]$.',
        answerRef: 'a',
      },
    ],
    answers: { a: { kind: 'true_false', correct: true } },
  },
  solution: {
    steps: [
      { markdown: 'Για $\\alpha>0$ ισχύει $|u|\\le \\alpha \\iff -\\alpha\\le u\\le \\alpha$.' },
      {
        markdown:
          'Άρα $-5\\le 2x-1\\le 5$, δηλαδή $-4\\le 2x\\le 6$ και $-2\\le x\\le 3$. Το σύνολο λύσεων είναι το $[-2,3]$: η πρόταση είναι **Σωστή**.',
      },
    ],
  },
  checks: { a: { py: 'solveset(Abs(2*x-1)<=5,x,S.Reals)==Interval(-2,3)' } },
};

const withText = (ex: BankExercise, slug: string, markdown: string): BankExercise => ({
  ...ex,
  slug,
  body: { ...ex.body, blocks: [{ type: 'text', markdown }, ...ex.body.blocks.slice(1)] },
});

/** stub model: solves correctly iff sample < rate*samples; rate by (slug, model); answers the key for true_false */
const stub = (rate: (slug: string, model: string) => number): ModelClient => ({
  async solve(ex, model, sample) {
    const ok = sample < Math.round(rate(ex.slug, model) * 4);
    return {
      a: String(
        ok
          ? (ex.body.answers.a as { correct: boolean }).correct
          : !(ex.body.answers.a as { correct: boolean }).correct,
      ),
    };
  },
});
const cfg = (client: ModelClient): LlmConfig => ({
  client,
  solvers: ['s1', 's2', 's3'],
  weak: ['w1'],
  strong: ['st1'],
  samples: 4,
  anchors: [
    { id: 'anchor-a', band: 'A', weak: 1, strong: 1 },
    { id: 'anchor-d', band: 'D', weak: 0.1, strong: 0.5 },
  ],
});

describe('gate 5 and 8 (stub model client)', () => {
  const good = cfg(stub(() => 1));
  it('gate 5 passes when 3 solvers agree, fails when one disagrees, fails without a client', async () => {
    expect((await gate5Agreement(base, good)).pass).toBe(true);
    expect(
      (await gate5Agreement(base, cfg(stub((_s, m) => (m === 's2' ? 0 : 1))))).reason,
    ).toContain('solver s2 disagrees');
    expect((await gate5Agreement(base, undefined)).pass).toBe(false);
    expect((await gate5Agreement(base, { ...good, solvers: ['s1', 's1', 's2'] })).pass).toBe(false);
  });
  it('gate 8 passes in band and fails off band', async () => {
    expect((await gate8Difficulty(base, good)).pass).toBe(true);
    const off = await gate8Difficulty(
      base,
      cfg(stub((_s, m) => (m === 'w1' ? 0.25 : m === 'st1' ? 0.5 : 1))),
    );
    expect(off.pass).toBe(false);
    expect(off.reason).toContain('band D');
    expect((await gate8Difficulty(base, { ...good, anchors: [] })).reason).toContain(
      'no teacher-labelled anchor',
    );
  });
  it('Haladyna rules on mcq', () => {
    expect(
      distractorIssues({ kind: 'mcq', options: ['α', 'β', 'όλες οι παραπάνω'], correct: 0 }),
    ).toContain('"all/none of the above" option');
    expect(distractorIssues({ kind: 'mcq', options: ['α', 'α'], correct: 0 }).length).toBe(2);
    expect(distractorIssues({ kind: 'mcq', options: ['1', '2', '3', '4'], correct: 1 })).toEqual(
      [],
    );
  });
});

describe.skipIf(!hasSympy)('pipeline over a seeded batch', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'pipe-'));
  const wrong: BankExercise = {
    ...withText(base, 'bad-wrong-answer', 'Θεωρούμε την ανίσωση $|3x-2|\\le 7$ στο $\\mathbb{R}$.'),
    checks: { a: { py: 'solveset(Abs(3*x-2)<=7,x,S.Reals)==Interval(-2,3)' } },
  };
  const syl = withText(
    base,
    'bad-out-of-syllabus',
    "Να βρείτε την παράγωγο της συνάρτησης $f(x)=x^2$ και να λύσετε την εξίσωση $f'(x)=4$.",
  );
  const dup = { ...base, slug: 'bad-duplicate' };
  const off = withText(
    base,
    'bad-off-band',
    'Δίνεται το σύνολο $A=\\{x\\in\\mathbb{R}: |x+4|\\le 1\\}$. Ισχύει $A=[-5,-3]$;',
  );
  writeFileSync(
    path.join(dir, 's1-1.json'),
    JSON.stringify({ chapter: '1', section: '1.1', exercises: [base, wrong, syl, dup, off] }),
  );
  copyFileSync(path.join(bank, 'syllabus.json'), path.join(dir, 'syllabus.json'));
  const client = stub((slug, m) =>
    slug === 'bad-off-band' && m !== 's1' && m !== 's2' && m !== 's3'
      ? m === 'w1'
        ? 0.25
        : 0.5
      : 1,
  );

  it('keeps a wrong answer, an out-of-ύλη method, a duplicate and an off-band item out; the good one goes to review, never published', async () => {
    const out = await runPipeline({ batchDir: dir, subject: 'math', llm: cfg(client), python: py });
    const by = Object.fromEntries(out.reports.map((r) => [r.slug, r]));
    const failed = (slug: string) => by[slug].gates.filter((g) => !g.pass).map((g) => g.gate);
    expect(by[base.slug].gates.filter((g) => !g.pass)).toEqual([]);
    expect(by[base.slug].status).toBe('review');
    expect(failed('bad-wrong-answer')).toContain('3-correctness');
    expect(failed('bad-out-of-syllabus')).toContain('1-syllabus');
    expect(failed('bad-duplicate')).toContain('7a-originality');
    expect(failed('bad-off-band')).toEqual(['8-difficulty']);
    for (const r of out.reports) expect(['review', 'rejected']).toContain(r.status); // type has no 'published'
    expect(out.reports.filter((r) => r.status === 'review').map((r) => r.slug)).toEqual([
      base.slug,
    ]);

    const rep = path.join(dir, 'report');
    writeReports(rep, dir, out);
    expect(readdirSync(path.join(rep, 'items')).sort()).toContain('bad-duplicate.md');
    const reviewed = JSON.parse(readFileSync(path.join(rep, 'review/s1-1.json'), 'utf8'));
    expect(reviewed.exercises.map((e: BankExercise) => e.slug)).toEqual([base.slug]);
  });

  it('without a model client nothing reaches review (gates 5 and 8 cannot pass)', async () => {
    const out = await runPipeline({ batchDir: dir, subject: 'math', python: py });
    expect(out.reports.every((r) => r.status === 'rejected')).toBe(true);
  });
});
