import { describe, expect, it } from 'vitest';
import { checkLocal, exerciseBody, solution } from './index.ts';

const sample = () => ({
  blocks: [
    { type: 'text', markdown: 'Δίνεται $f(x)=x^2$.' },
    { type: 'image', mediaId: 'm1', alt: 'Γραφική παράσταση' },
    { type: 'part', label: 'α', prompt: 'Σωστό;', answerRef: 'a' },
    { type: 'part', label: 'β', prompt: 'Υπολόγισε f(2)', answerRef: 'b' },
    { type: 'part', label: 'γ', prompt: "Βρες f'(x)", answerRef: 'c' },
  ],
  answers: {
    a: { kind: 'mcq', options: ['ναι', 'όχι'], correct: 0 },
    b: { kind: 'numeric', value: 4, tolerance: 0 },
    c: { kind: 'expression', expected: '2*x' },
  },
});

describe('exerciseBody', () => {
  it('parses a 3-part exercise', () => {
    expect(exerciseBody.safeParse(sample()).success).toBe(true);
  });
  it('rejects image without alt', () => {
    const s = sample() as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    delete s.blocks[1].alt;
    expect(exerciseBody.safeParse(s).success).toBe(false);
  });
  it('rejects a part whose answerRef is missing from answers', () => {
    const s = sample() as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    delete s.answers.b;
    const r = exerciseBody.safeParse(s);
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(['blocks', 3, 'answerRef']);
  });
});

describe('solution', () => {
  it('requires at least one step', () => {
    expect(solution.safeParse({ steps: [] }).success).toBe(false);
    expect(solution.safeParse({ steps: [{ markdown: 'x' }] }).success).toBe(true);
  });
});

describe('gap answers', () => {
  const spec = { kind: 'fill_blank', blanks: [['ἐλύθησαν'], ['γενική απόλυτη']] } as const;
  const check = (...blanks: string[]) =>
    checkLocal(
      { kind: 'fill_blank', blanks: spec.blanks.map((b) => [...b]) },
      {
        type: 'fill_blank',
        blanks,
      },
    );
  it('ignore accents, breathings, case, final sigma and extra spaces, and nothing else', () => {
    expect(check('ελύθησαν', ' Γενικη  ΑΠΟΛΥΤΗ ')).toBe(true);
    expect(check('ελύθησα', 'γενική απόλυτη')).toBe(false);
  });
});
