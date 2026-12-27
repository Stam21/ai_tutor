// Invite a friend. The reward waits for real practice and has a ceiling, so empty accounts earn nothing.
import { randomBytes } from 'node:crypto';
import { and, count, eq, isNotNull, isNull } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { dailyActivity, invite, referral, xpLedger } from './schema';

export const INVITE = { xp: 50, days: 3, max: 10, claimDays: 7 };
export const claimInput = z.object({ code: z.string().regex(/^[0-9a-f]{12}$/) });

export async function myInvite(db: Db, userId: string) {
  await db
    .insert(invite)
    .values({ userId, code: randomBytes(6).toString('hex') })
    .onConflictDoNothing();
  const [{ code }] = await db.select().from(invite).where(eq(invite.userId, userId));
  const [n] = await db
    .select({ friends: count(), rewarded: count(referral.rewardedAt) })
    .from(referral)
    .where(eq(referral.inviterId, userId));
  const { xp, days, max } = INVITE;
  return { code, ...n, xp, days, max };
}

/** A new student says whose link brought them. Once, in their first days, and never their own. */
export async function claimInvite(
  db: Db,
  me: { id: string; createdAt: Date },
  code: string,
  now = new Date(),
) {
  if (+now - +new Date(me.createdAt) > INVITE.claimDays * 864e5) return false;
  const [from] = await db.select().from(invite).where(eq(invite.code, code));
  if (!from || from.userId === me.id) return false;
  const made = await db
    .insert(referral)
    .values({ userId: me.id, inviterId: from.userId })
    .onConflictDoNothing()
    .returning({ id: referral.id });
  return made.length > 0;
}

/** Called by the XP worker after an attempt is counted. */
export async function rewardInvite(
  tx: Pick<Db, 'select' | 'insert' | 'update'>,
  userId: string,
  at: Date,
) {
  const [r] = await tx
    .select()
    .from(referral)
    .where(and(eq(referral.userId, userId), isNull(referral.rewardedAt)));
  if (!r) return;
  const [{ days }] = await tx
    .select({ days: count() })
    .from(dailyActivity)
    .where(eq(dailyActivity.userId, userId));
  if (days < INVITE.days) return;
  const [{ paid }] = await tx
    .select({ paid: count() })
    .from(referral)
    .where(and(eq(referral.inviterId, r.inviterId), isNotNull(referral.rewardedAt)));
  // The row's id, not the friend's: the ledger of one must not name the other.
  const line = (who: string, to: string) => ({
    ...{ userId: to, eventId: `${who}:${r.id}`, xp: INVITE.xp, createdAt: at },
  });
  await tx
    .insert(xpLedger)
    .values([line('invited', userId), ...(paid < INVITE.max ? [line('inviter', r.inviterId)] : [])])
    .onConflictDoNothing();
  await tx.update(referral).set({ rewardedAt: at }).where(eq(referral.id, r.id));
}
