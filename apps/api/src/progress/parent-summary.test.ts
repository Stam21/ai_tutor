import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../db';
import { parentLink, user } from '../identity/schema';
import type { Auth } from '../identity/auth';
import { ParentSummaryController } from './parent-summary.controller';
import { sendWeeklyDigest, weeklySummary } from './parent-summary';
import { streakOf } from './dashboard';
import { dailyActivity, digestSent, mastery } from './schema';

const NOW = new Date('2026-12-20T16:30:00Z'); // Sunday 18:30 Athens

describe('parent summary', () => {
  let db: Db;
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    const mk = (id: string, role: string) =>
      db.insert(user).values({ id, name: id, email: `${id}@example.com`, role });
    for (const [id, role] of [
      ['kid', 'student'],
      ['kid2', 'student'],
      ['stranger-kid', 'student'],
      ['mama', 'parent'],
      ['other', 'parent'],
    ])
      await mk(id, role);
    await db.insert(parentLink).values([
      { parentId: 'mama', studentId: 'kid' },
      { parentId: 'mama', studentId: 'kid2' },
    ]);
    await db.insert(dailyActivity).values([
      { userId: 'kid', day: '2026-12-20', ms: 600000, attempts: 4 },
      { userId: 'kid', day: '2026-12-19', ms: 1200000, attempts: 6 },
      { userId: 'kid', day: '2026-12-17', ms: 60000, attempts: 1 },
      { userId: 'kid', day: '2026-12-10', ms: 999999, attempts: 9 }, // outside the 7 days
      { userId: 'stranger-kid', day: '2026-12-20', ms: 60000, attempts: 77 },
    ]);
    await db.insert(mastery).values([
      { userId: 'kid', objectiveId: 1, pKnown: 0.2, attempts: 5, correct: 1 },
      { userId: 'kid', objectiveId: 2, pKnown: 0.9, attempts: 5, correct: 5 },
      { userId: 'kid', objectiveId: 3, pKnown: 0.5, attempts: 0, correct: 0 }, // never tried: not "weak"
    ]);
  }, 60000);

  it('matches fixture rows', async () => {
    const s = await weeklySummary(db, 'kid', NOW);
    expect(s).toMatchObject({ minutesStudied: 31, attempts: 11, accuracy: 60, streak: 2 });
    expect(s.weakObjectives.map((w) => w.objectiveId)).toEqual([1, 2]);
    expect(s.weakObjectives[0].explanation).toContain('20%');
  });

  it('linked parent gets 200, unlinked parent gets 403', async () => {
    const as = (id: string) =>
      new ParentSummaryController(db, {
        api: { getSession: async () => ({ user: { id } }) },
      } as unknown as Auth);
    expect((await as('mama').summary('kid', {})).attempts).toBeGreaterThanOrEqual(0);
    await expect(as('other').summary('kid', {})).rejects.toMatchObject({ status: 403 });
    await expect(as('mama').summary('stranger-kid', {})).rejects.toMatchObject({ status: 403 });
  });

  it('digest: one email per parent, only own children', async () => {
    const sent: { to: string; text: string }[] = [];
    const n = await sendWeeklyDigest(db, async (to, _s, text) => void sent.push({ to, text }), NOW);
    expect(n).toBe(1);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('mama@example.com');
    expect(sent[0].text).toContain('kid: 31 λεπτά μελέτης, 11 προσπάθειες');
    expect(sent[0].text).toContain('kid2:');
    expect(sent[0].text).not.toContain('stranger-kid');
    expect(sent[0].text).not.toContain('77');
  });

  it('digest: repeated and concurrent runs send once', async () => {
    await db.delete(digestSent);
    const sent: string[] = [];
    const send = async (to: string) => void sent.push(to);
    expect(await sendWeeklyDigest(db, send, NOW)).toBe(1);
    expect(await sendWeeklyDigest(db, send, NOW)).toBe(0);
    const NEXT = new Date('2026-12-27T16:30:00Z');
    const both = await Promise.all([
      sendWeeklyDigest(db, send, NEXT),
      sendWeeklyDigest(db, send, NEXT),
    ]);
    expect(both.sort()).toEqual([0, 1]);
    expect(sent).toHaveLength(2);
  });

  it('streak counts days with study time but no attempts', async () => {
    await db
      .insert(dailyActivity)
      .values({ userId: 'kid2', day: '2026-12-20', ms: 5000, attempts: 0 });
    const days = ['2026-12-20'];
    expect((await weeklySummary(db, 'kid2', NOW)).streak).toBe(streakOf(days, NOW));
    expect(streakOf(days, NOW)).toBe(1);
  });
});
