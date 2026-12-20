import { expect, it } from 'vitest';
import { devLeaderboardSeed } from './dev-leaderboard-seed';

it('is not registered in production', () => {
  expect(devLeaderboardSeed('production')).toEqual([]);
});
