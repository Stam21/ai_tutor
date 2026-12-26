import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { sameFormula } from '../preview/latex';

it('accepts equivalent forms and rejects others', () => {
  for (const [a, b] of [
    ['2(x+1)', '2x+2'],
    ['3\\ln2-\\ln3', '\\ln\\frac{8}{3}'],
    ['4\\exponentialE^{-2}', '\\frac4{e^2}'],
    ['\\frac{9}{2\\sqrt5}', '\\frac{9\\sqrt{5}}{10}'],
    ['-xe^{-x}-e^{-x}', '-(x+1)e^{-x}'],
    ['a\\left(\\ln a-1\\right)+1', 'a\\ln a-a+1'],
  ])
    expect(sameFormula(a, b), `${a} = ${b}`).toBe(true);
  for (const [a, b] of [
    ['2x+1', '2x+2'],
    ['x^2', '2x'],
    ['\\frac{', 'x'],
    ['', 'x'],
    ['2.718', 'e'],
  ])
    expect(sameFormula(a, b), `${a} ≠ ${b}`).toBe(false);
});

it('reads every formula key of the exercise bank', () => {
  const dir = path.join(import.meta.dirname, '../../api/seed/bank/math');
  const keys = readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => /s\d-\d+\.json$/.test(f))
    .flatMap((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')).exercises)
    .flatMap((e) => Object.values(e.body.answers) as { kind: string; expected: string }[])
    .filter((a) => a.kind === 'expression');
  expect(keys.length).toBeGreaterThan(30);
  for (const k of keys) expect(sameFormula(k.expected, k.expected), k.expected).toBe(true);
});
