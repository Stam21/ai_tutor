import { describe, expect, it } from 'vitest';
import { answerPayload } from './answer-payload';

const cases: Record<string, [unknown, unknown]> = {
  choices: [
    { type: 'choices', selected: [0, 2] },
    { type: 'choices', selected: [] },
  ],
  true_false: [
    { type: 'true_false', value: 'Σωστό' },
    { type: 'true_false', value: 'maybe' },
  ],
  numeric: [
    { type: 'numeric', value: 4.5 },
    { type: 'numeric', value: '4' },
  ],
  math: [
    { type: 'math', latex: '\\frac{1}{2}' },
    { type: 'math', latex: '' },
  ],
  matching: [
    { type: 'matching', pairs: [[0, 1]] },
    { type: 'matching', pairs: [] },
  ],
  fill_blank: [
    { type: 'fill_blank', blanks: ['x'] },
    { type: 'fill_blank', blanks: [1] },
  ],
  free_text: [
    { type: 'free_text', text: 'απάντηση', selfAssessment: 'Μερικώς' },
    { type: 'free_text', text: 'x', selfAssessment: 'Ίσως' },
  ],
};

describe('answerPayload', () => {
  for (const [name, [ok, bad]] of Object.entries(cases)) {
    it(`${name}: valid accepted, invalid rejected`, () => {
      expect(answerPayload.safeParse(ok).success).toBe(true);
      expect(answerPayload.safeParse(bad).success).toBe(false);
    });
  }
});
