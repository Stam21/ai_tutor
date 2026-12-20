import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../db';
import * as s from '../curriculum/schema';
import { dashboard, streakOf } from './dashboard';
import { ProgressController } from './progress.controller';
import { dailyActivity, mastery } from './schema';

let db: Db;
let subjectId: number;
let ids: number[];
let user = 'u1';
let ctl: ProgressController;

beforeAll(async () => {
  db = await createDb({ pgliteDir: 'memory://' });
  await db.insert(s.schoolType).values({ id: 'GEL', name: 'ΓΕΛ' });
  const [c] = await db
    .insert(s.schoolClass)
    .values({ schoolTypeId: 'GEL', code: 'C', name: 'Γ' })
    .returning();
  const [sub] = await db
    .insert(s.subject)
    .values({ classId: c.id, slug: 'math', name: 'Μαθηματικά' })
    .returning();
  subjectId = sub.id;
  const [b] = await db.insert(s.book).values({ subjectId, title: 'b' }).returning();
  ids = [];
  for (const [i, n] of [3, 1].entries()) {
    const [ch] = await db
      .insert(s.chapter)
      .values({ bookId: b.id, title: `ch${i}`, position: i })
      .returning();
    const [se] = await db
      .insert(s.section)
      .values({ chapterId: ch.id, title: `sec${i}` })
      .returning();
    const [t] = await db.insert(s.topic).values({ sectionId: se.id, title: 't' }).returning();
    const o = await db
      .insert(s.learningObjective)
      .values(Array.from({ length: n }, (_, k) => ({ topicId: t.id, description: `o${i}${k}` })))
      .returning();
    ids.push(...o.map((x) => x.id));
  }
  // ch0: attempts 4+2+0 = 6 (>=5); ch1: 2 attempts -> null
  await db.insert(mastery).values([
    { userId: 'u1', objectiveId: ids[0], pKnown: 0.9, attempts: 4, correct: 4 },
    { userId: 'u1', objectiveId: ids[1], pKnown: 0.2, attempts: 2, correct: 1 },
    { userId: 'u1', objectiveId: ids[3], pKnown: 0.5, attempts: 2, correct: 1 },
  ]);
  await db.insert(dailyActivity).values([
    { userId: 'u1', day: '2026-12-18', ms: 1000, attempts: 1 },
    { userId: 'u1', day: '2026-12-19', ms: 2000, attempts: 2 },
  ]);
  const auth = { api: { getSession: async () => (user ? { user: { id: user } } : null) } };
  ctl = new ProgressController(db, auth as never);
});

describe('dashboard', () => {
  it('chapter mastery, weakest order, time, streak, readiness', async () => {
    const r = (await dashboard(db, 'u1', subjectId, new Date('2026-12-19T10:00:00Z')))!;
    expect(r.chapters[0].mastery).toBeCloseTo((0.9 + 0.2 + 0.3) / 3);
    expect(r.weakest.map((w) => w.objectiveId)).toEqual([ids[1], ids[3], ids[0]]);
    expect(r.weakest[0]).toMatchObject({ explanation: '1/2 σωστές', section: 'sec0' });
    expect(r.timeStudiedMs).toBe(3000);
    expect(r.streakDays).toBe(2);
    expect(r.readiness).toEqual({
      score: Math.round(((0.9 + 0.2 + 0.3 + 0.5) / 4) * 100),
      estimate: true,
    });
  });

  it('chapter with under 5 attempts has mastery null', async () => {
    const r = (await dashboard(db, 'u1', subjectId))!;
    expect(r.chapters[1].mastery).toBeNull();
  });

  it('anonymous 401, unknown subject 404, bad subject 400', async () => {
    user = '';
    await expect(ctl.dashboard({ subject: '1' }, {})).rejects.toMatchObject({ status: 401 });
    user = 'u1';
    await expect(ctl.dashboard({ subject: '9999' }, {})).rejects.toMatchObject({ status: 404 });
    await expect(ctl.dashboard({ subject: 'x' }, {})).rejects.toMatchObject({ status: 400 });
    expect((await ctl.dashboard({ subject: String(subjectId) }, {})).subjectId).toBe(subjectId);
  });

  it('streak: yesterday still counts, a gap resets', () => {
    expect(streakOf(['2026-12-18', '2026-12-17'], new Date('2026-12-19T10:00:00Z'))).toBe(2);
    expect(streakOf(['2026-12-16'], new Date('2026-12-19T10:00:00Z'))).toBe(0);
    const late = new Date('2026-12-19T22:30:00Z'); // 00:30 on the 20th in Athens
    expect(streakOf(['2026-12-20'], late)).toBe(1);
    expect(streakOf(['2026-12-19', '2026-12-20'], late)).toBe(2);
    expect(streakOf(['2026-12-18', '2026-12-19'], late)).toBe(2); // today not yet missed: grace
    expect(streakOf(['2026-12-17', '2026-12-18'], late)).toBe(0); // yesterday missed
  });
});
