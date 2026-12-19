import { and, eq, gt, sql } from 'drizzle-orm';
import type { Db } from '../db';
import { dailyUsage, entitlement } from './schema';

const num = (v: string | undefined, d: number) => (v && Number.isInteger(Number(v)) && Number(v) >= 0 ? Number(v) : d);
export const limits = () => ({ checks: num(process.env.FREE_DAILY_CHECKS, 20), fullSolutions: num(process.env.FREE_DAILY_FULL_SOLUTIONS, 5) });

export const athensDay = (now: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Athens' }).format(now); // YYYY-MM-DD

export async function isPremium(db: Db, userId: string, now: Date) {
  const r = await db.select({ id: entitlement.id }).from(entitlement).where(and(eq(entitlement.userId, userId), gt(entitlement.validUntil, now))).limit(1);
  return r.length > 0;
}

/** Counts one use and returns true, or returns false (counting nothing) when the free limit is reached. One atomic upsert. */
export async function consume(db: Db, userId: string, kind: 'checks' | 'fullSolutions', now = new Date(), day = athensDay(now)) {
  if (await isPremium(db, userId, now)) return true;
  const limit = limits()[kind];
  if (limit < 1) return false;
  const col = dailyUsage[kind];
  const rows = await db
    .insert(dailyUsage)
    .values({ userId, day, [kind]: 1 })
    .onConflictDoUpdate({ target: [dailyUsage.userId, dailyUsage.day], set: { [kind]: sql`${col} + 1` }, setWhere: sql`${col} < ${limit}` })
    .returning({ n: col });
  return rows.length > 0;
}

/** Gives back one use counted by `consume` (the request failed). Premium uses are never counted, so never refunded. */
export async function refund(db: Db, userId: string, kind: 'checks' | 'fullSolutions', day: string, now = new Date()) {
  if (await isPremium(db, userId, now)) return;
  const col = dailyUsage[kind];
  await db.update(dailyUsage).set({ [kind]: sql`${col} - 1` }).where(and(eq(dailyUsage.userId, userId), eq(dailyUsage.day, day), gt(col, 0)));
}
