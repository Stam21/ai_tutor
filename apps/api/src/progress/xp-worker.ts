import { asc, eq, sql } from 'drizzle-orm';
import type { Db } from '../db';
import { ack, eventSchema, readBatch } from '../events/events';
import { streakOf } from './dashboard';
import { athensDay } from '../marketplace/entitlements';
import { rewardInvite } from './invite';
import { dailyActivity, userBadge, xpLedger } from './schema';

const CONSUMER = 'xp';
export const LEVELS = [0, 50, 150, 300, 500, 800, 1200, 1800, 2600, 3600]; // total XP needed for level 1..10
export const levelOf = (xp: number) => LEVELS.filter((t) => xp >= t).length;

export async function userStreak(db: Pick<Db, 'select'>, userId: string, now = new Date()) {
  const rows = await db
    .select({ day: dailyActivity.day })
    .from(dailyActivity)
    .where(eq(dailyActivity.userId, userId));
  return streakOf(
    rows.map((r) => r.day),
    now,
  );
}

/** Processes one batch; idempotent: xp_ledger.event_id is unique and side effects only follow a fresh ledger row. */
export async function runXpBatch(db: Db, n = 100) {
  return db.transaction(async (tx) => {
    const batch = await readBatch(tx, CONSUMER, n);
    for (const ev of batch) {
      if (ev.type !== 'exercise_attempted') continue;
      const parsed = eventSchema.safeParse({
        type: ev.type,
        version: ev.version,
        payload: ev.payload,
      });
      if (!parsed.success) {
        console.warn(`xp worker: skipping malformed outbox row ${ev.id}`); // acked with the batch, never a poison pill
        continue;
      }
      const p = parsed.data.payload;
      const ms = Math.min(p.duration_ms, 3_600_000); // daily_activity.ms is int4
      // shortcut: events carry no exercise id, so any step_revealed since the user's previous attempt halves this attempt's XP
      const revealed =
        (await tx.execute(sql`select 1 from events.outbox where type = 'step_revealed' and payload->>'user_id' = ${p.user_id}
        and id < ${ev.id} and id > coalesce((select max(id) from events.outbox where type = 'exercise_attempted' and payload->>'user_id' = ${p.user_id} and id < ${ev.id}), 0) limit 1`)) as unknown as {
          rows: unknown[];
        };
      const base = p.correct ? 10 : 2;
      const xp = revealed.rows.length ? base / 2 : base;
      const fresh = await tx
        .insert(xpLedger)
        .values({ userId: p.user_id, eventId: `outbox:${ev.id}`, xp, createdAt: ev.createdAt })
        .onConflictDoNothing()
        .returning({ id: xpLedger.id });
      if (!fresh.length) continue;
      await tx
        .insert(dailyActivity)
        .values({ userId: p.user_id, day: athensDay(ev.createdAt), ms, attempts: 1 })
        .onConflictDoUpdate({
          target: [dailyActivity.userId, dailyActivity.day],
          set: {
            ms: sql`least(${dailyActivity.ms} + ${ms}, 86400000)`,
            attempts: sql`${dailyActivity.attempts} + 1`,
          },
        });
      await rewardInvite(tx, p.user_id, ev.createdAt);
      const badges = ['first_exercise'];
      if ((await userStreak(tx, p.user_id, ev.createdAt)) >= 7) badges.push('streak_7');
      const c = (
        (await tx.execute(
          sql`select count(*)::int as c from events.outbox where type = 'exercise_attempted' and id <= ${ev.id} and payload->>'user_id' = ${p.user_id} and payload->>'correct' = 'true'`,
        )) as unknown as { rows: { c: number }[] }
      ).rows[0];
      if (c.c >= 100) badges.push('correct_100');
      await tx
        .insert(userBadge)
        .values(badges.map((badge) => ({ userId: p.user_id, badge })))
        .onConflictDoNothing();
    }
    if (batch.length) await ack(tx, CONSUMER, batch[batch.length - 1].id);
    return batch.length;
  });
}

export async function progressSummary(db: Db, userId: string, now = new Date()) {
  const [t] = await db
    .select({ xp: sql<number>`coalesce(sum(${xpLedger.xp}), 0)::int` })
    .from(xpLedger)
    .where(eq(xpLedger.userId, userId));
  const badges = await db
    .select({ badge: userBadge.badge })
    .from(userBadge)
    .where(eq(userBadge.userId, userId))
    .orderBy(asc(userBadge.earnedAt));
  return {
    xp: t.xp,
    level: levelOf(t.xp),
    streak: await userStreak(db, userId, now),
    badges: badges.map((b) => b.badge),
  };
}
