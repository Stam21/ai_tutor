import { beforeAll, describe, expect, it } from 'vitest';
import { createDb } from '../db';
import { user } from '../identity/schema';
import { pseudonym, weekStartAthens, weeklyLeaderboard } from './leaderboard';
import { xpLedger } from './schema';

const NOW = new Date('2026-12-16T10:00:00Z'); // Wednesday
const LAST_WEEK = new Date('2026-12-13T10:00:00Z');

describe('weekStartAthens', () => {
  it('is Monday 00:00 Athens (winter +2, summer +3)', () => {
    expect(weekStartAthens(NOW).toISOString()).toBe('2026-12-13T22:00:00.000Z');
    expect(weekStartAthens(new Date('2026-07-01T10:00:00Z')).toISOString()).toBe('2026-06-28T21:00:00.000Z');
  });
});

describe('weeklyLeaderboard', () => {
  let db: Awaited<ReturnType<typeof createDb>>;
  let n = 0;
  const addUser = (id: string, schoolClass: string) =>
    db.insert(user).values({ id, name: `Name ${id}`, email: `${id}@secret.example`, schoolClass });
  const xp = (userId: string, amount: number, createdAt = NOW) =>
    db.insert(xpLedger).values({ userId, eventId: `e${n++}`, xp: amount, createdAt });

  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    await addUser('me', 'B');
    await addUser('other-class', 'C');
    await xp('me', 1);
    await xp('me', 500, LAST_WEEK); // last week: excluded
    await xp('other-class', 9999);
    for (let i = 0; i < 55; i++) {
      await addUser(`u${i}`, 'B');
      await xp(`u${i}`, 10 + i);
    }
  }, 60000);

  it('excludes last week and other classes; own rank outside top 50 is returned', async () => {
    const r = await weeklyLeaderboard(db, 'me', NOW);
    expect(r.top).toHaveLength(50);
    expect(r.top[0].xp).toBe(64);
    expect(r.top.every((e) => e.xp >= 15)).toBe(true);
    expect(r.me).toMatchObject({ rank: 56, xp: 1, me: true });
    expect(r.top.some((e) => e.me)).toBe(false);
  });

  it('exposes no name, email or raw user id', async () => {
    const json = JSON.stringify(await weeklyLeaderboard(db, 'u3', NOW));
    for (const bad of ['Name ', '@secret.example', 'other-class', '"u3"', 'userId']) expect(json).not.toContain(bad);
    expect(json).toContain('Μαθητής #');
  });

  it('label is a keyed hash', () => {
    const a = pseudonym('u1');
    process.env.LEADERBOARD_SECRET = 'another';
    try {
      expect(pseudonym('u1')).not.toBe(a);
    } finally {
      delete process.env.LEADERBOARD_SECRET;
    }
  });
});
