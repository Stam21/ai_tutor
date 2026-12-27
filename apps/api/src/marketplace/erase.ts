import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Db } from '../db';
import { stripeConfig } from './billing';
import {
  dailyUsage,
  entitlement,
  product,
  productReview,
  purchase,
  purchaseRequest,
  stripeSubscription,
  teacher,
} from './schema';

/** The shop page goes. With sales, the legal name and tax number stay (tax law), and buyers keep what they bought. */
async function eraseTeacher(tx: Pick<Db, 'select' | 'update' | 'delete'>, userId: string) {
  const [t] = await tx.select().from(teacher).where(eq(teacher.userId, userId));
  if (!t) return;
  const products = await tx
    .select({ id: product.id })
    .from(product)
    .where(eq(product.teacherId, t.id));
  let sold = false;
  for (const { id } of products) {
    const [sale] = await tx
      .select({ id: purchase.id })
      .from(purchase)
      .where(eq(purchase.productId, id))
      .limit(1);
    if (sale) {
      sold = true;
      await tx.update(product).set({ status: 'archived' }).where(eq(product.id, id));
    } else {
      await tx.delete(purchaseRequest).where(eq(purchaseRequest.productId, id));
      await tx.delete(product).where(eq(product.id, id));
    }
  }
  if (!sold) await tx.delete(teacher).where(eq(teacher.id, t.id));
  else
    await tx
      .update(teacher)
      .set({
        ...{ userId: `erased:${randomUUID()}`, displayName: '-', bio: '', qualifications: '' },
        ...{ subjects: [], status: 'suspended' },
      })
      .where(eq(teacher.id, t.id));
}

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
    // Sales stay for the tax books, without the person. A new id per row, so rows cannot be joined again.
    for (const col of ['studentId', 'buyerId'] as const) {
      const rows = await tx
        .select({ id: purchase.id })
        .from(purchase)
        .where(eq(purchase[col], userId));
      for (const { id } of rows)
        await tx
          .update(purchase)
          .set({ [col]: `erased:${randomUUID()}` })
          .where(eq(purchase.id, id));
    }
    await tx.delete(purchaseRequest).where(eq(purchaseRequest.studentId, userId));
    await tx.delete(productReview).where(eq(productReview.userId, userId));
    await eraseTeacher(tx, userId);
    await tx.delete(entitlement).where(eq(entitlement.userId, userId));
    await tx.delete(dailyUsage).where(eq(dailyUsage.userId, userId));
  });
}
