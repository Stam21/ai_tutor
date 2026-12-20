import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Db } from '../db';
import { stripeConfig } from './billing';
import { dailyUsage, entitlement, stripeSubscription } from './schema';

/**
 * Cancels the user's Stripe subscriptions at once, deletes entitlement and usage, and pseudonymises the billing rows
 * we must keep (stripe_subscription; stripe_event and receipts hold no user id/email). Idempotent.
 */
export async function eraseUser(db: Db, userId: string, fetchFn: typeof fetch = fetch) {
  const subs = await db
    .select()
    .from(stripeSubscription)
    .where(eq(stripeSubscription.userId, userId));
  if (subs.length) {
    const { key } = stripeConfig();
    if (!key) throw new Error('STRIPE_SECRET_KEY unset, cannot cancel subscription');
    for (const s of subs) {
      const res = await fetchFn(
        `https://api.stripe.com/v1/subscriptions/${encodeURIComponent(s.id)}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${key}` } },
      );
      if (!res.ok && res.status !== 404) throw new Error(`Stripe HTTP ${res.status}`); // 404: already gone, so a retry passes
    }
  }
  await db.transaction(async (tx) => {
    await tx
      .update(stripeSubscription)
      .set({ userId: `erased:${randomUUID()}` })
      .where(eq(stripeSubscription.userId, userId));
    await tx.delete(entitlement).where(eq(entitlement.userId, userId));
    await tx.delete(dailyUsage).where(eq(dailyUsage.userId, userId));
  });
}
