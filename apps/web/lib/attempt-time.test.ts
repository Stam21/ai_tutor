import { expect, test } from 'vitest';
import { timeSpentMs } from './attempt-time';

test('whole ms from open to submit, never negative, capped', () => {
  expect(timeSpentMs(1000, 4500)).toBe(3500);
  expect(timeSpentMs(1000, 1000.9)).toBe(0);
  expect(timeSpentMs(1000, 4500.7)).toBe(3500);
  expect(timeSpentMs(5000, 1000)).toBe(0);
  expect(timeSpentMs(0, 5e9)).toBe(1e9);
});
