import { and, eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../db';
import { emit, type DomainEvent } from '../events/events';
import { outbox } from '../events/schema';
import { dailyActivity, userBadge, xpLedger } from './schema';
import { streakOf } from './dashboard';
import { levelOf, progressSummary, runXpBatch } from './xp-worker';

describe('xp worker', () => {
  let db: Db;
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
  }, 60000);
  const ev = (user_id: string, type: string, correct: boolean | null = true) =>
    ({
      type,
      version: 1,
      payload: { user_id, objective_ids: [1], duration_ms: 1000, correct, client: 'web' },
    }) as DomainEvent;
  const at = async (e: DomainEvent, iso: string) => {
    await emit(db, e);
    await db
      .update(outbox)
      .set({ createdAt: new Date(iso) })
      .where(sql`id = (select max(id) from events.outbox)`);
  };

  it('awards xp, halves after step reveal, and replay adds nothing', async () => {
    await at(ev('a', 'exercise_attempted'), '2026-12-01T10:00:00Z');
    await at(ev('a', 'step_revealed', null), '2026-12-01T10:01:00Z');
    await at(ev('a', 'exercise_attempted', false), '2026-12-01T10:02:00Z');
    await runXpBatch(db);
    const xps = async () =>
      (await db.select().from(xpLedger).where(eq(xpLedger.userId, 'a'))).map((r) => r.xp).sort();
    expect(await xps()).toEqual([1, 10]);
    await db.execute(sql`delete from events.consumer_offset`); // force a full replay
    await runXpBatch(db);
    expect(await xps()).toEqual([1, 10]);
    expect(
      (await db.select().from(dailyActivity).where(eq(dailyActivity.userId, 'a')))[0].attempts,
    ).toBe(2);
  });

  it('streak over Athens days (23:30 counts for its own day), gap resets, 7-day badge once', async () => {
    // 21:30Z is 23:30 Athens on Dec 10; 22:30Z is already Dec 11 in Athens
    for (const t of ['2026-12-10T21:30:00Z', '2026-12-10T22:30:00Z', '2026-12-12T08:00:00Z'])
      await at(ev('b', 'exercise_attempted'), t);
    await runXpBatch(db);
    const days = (await db.select().from(dailyActivity).where(eq(dailyActivity.userId, 'b'))).map(
      (r) => r.day,
    );
    expect(days.sort()).toEqual(['2026-12-10', '2026-12-11', '2026-12-12']);
    expect(await progressSummary(db, 'b', new Date('2026-12-12T12:00:00Z'))).toMatchObject({
      streak: 3,
      xp: 30,
      badges: ['first_exercise'],
    });
    expect((await progressSummary(db, 'b', new Date('2026-12-14T12:00:00Z'))).streak).toBe(0); // gap day
    for (const d of ['13', '14', '15', '16', '16'])
      await at(ev('b', 'exercise_attempted'), `2026-12-${d}T08:00:00Z`);
    await runXpBatch(db);
    expect((await progressSummary(db, 'b', new Date('2026-12-16T12:00:00Z'))).streak).toBe(7);
    const rows = await db
      .select()
      .from(userBadge)
      .where(and(eq(userBadge.userId, 'b'), eq(userBadge.badge, 'streak_7')));
    expect(rows).toHaveLength(1);
  });

  it('pure helpers', () => {
    const noon = new Date('2026-12-12T12:00:00Z');
    expect(streakOf(['2026-12-10', '2026-12-12'], noon)).toBe(1);
    expect(streakOf(['2026-12-10', '2026-12-11'], noon)).toBe(2); // yesterday grace
    expect(streakOf(['2026-12-12'], new Date('2026-12-11T22:30:00Z'))).toBe(1); // 00:30 Athens on the 12th
    expect(levelOf(0)).toBe(1);
    expect(levelOf(150)).toBe(3);
  });

  it('clamps huge durations and skips malformed rows without stalling', async () => {
    await db.execute(
      sql`insert into events.outbox (type, version, payload) values ('exercise_attempted', 1, '{"user_id":"p"}'::jsonb)`,
    );
    await emit(db, {
      type: 'exercise_attempted',
      version: 1,
      payload: {
        user_id: 'p',
        objective_ids: [1],
        duration_ms: 3_000_000_000,
        correct: true,
        client: 'web',
      },
    });
    await runXpBatch(db);
    expect(
      (await db.select().from(xpLedger).where(eq(xpLedger.userId, 'p'))).map((r) => r.xp),
    ).toEqual([10]);
    expect((await db.select().from(dailyActivity).where(eq(dailyActivity.userId, 'p')))[0].ms).toBe(
      3_600_000,
    );
  });
});
