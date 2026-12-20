import { describe, expect, it } from 'vitest';
import { bktUpdate, eloUpdate, predictCorrect } from './model';

describe('model', () => {
  it('correct raises and wrong lowers p_known', () => {
    expect(bktUpdate(0.4, true)).toBeGreaterThan(0.4);
    expect(bktUpdate(0.4, false)).toBeLessThan(0.4);
  });
  it('revealed steps reduce credit for a correct answer', () => {
    const none = bktUpdate(0.4, true, 0);
    const two = bktUpdate(0.4, true, 2);
    expect(two).toBeGreaterThan(0.4);
    expect(two).toBeLessThan(none);
  });
  it('stepsRevealed is clamped to [0, total steps]', () => {
    expect(bktUpdate(0.4, true, -5)).toBe(bktUpdate(0.4, true, 0));
    expect(bktUpdate(0.4, true, 99, 1)).toBe(bktUpdate(0.4, true, 1));
  });
  it('item that strong students get wrong rates higher than one they get right', () => {
    let hard = 1500;
    let easy = 1500;
    for (let i = 0; i < 20; i++) {
      hard = eloUpdate(1800, hard, false).item;
      easy = eloUpdate(1800, easy, true).item;
    }
    expect(hard).toBeGreaterThan(easy);
    expect(predictCorrect(1800, hard)).toBeLessThan(predictCorrect(1800, easy));
  });
});
