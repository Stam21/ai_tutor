import { eq, or } from 'drizzle-orm';
import type { Db } from '../db';
import { dailyActivity, invite, mastery, referral, userBadge, xpLedger } from './schema';

/** GDPR erasure: streak and leaderboard are derived from these tables, so nothing else is stored. Idempotent. */
export async function eraseUser(db: Db, userId: string) {
  await db.transaction(async (tx) => {
    await tx.delete(mastery).where(eq(mastery.userId, userId));
    await tx.delete(dailyActivity).where(eq(dailyActivity.userId, userId));
    await tx.delete(xpLedger).where(eq(xpLedger.userId, userId));
    await tx.delete(invite).where(eq(invite.userId, userId));
    await tx
      .delete(referral)
      .where(or(eq(referral.userId, userId), eq(referral.inviterId, userId)));
    await tx.delete(userBadge).where(eq(userBadge.userId, userId));
  });
}
