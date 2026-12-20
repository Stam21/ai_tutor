import { createHmac, timingSafeEqual } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { ageOn } from '../identity/profile';
import { birthDateOf } from '../identity/directory';
import { isParentOf } from '../identity/parent';
import { entitlement, stripeEvent, stripeSubscription } from './schema';

const TOLERANCE_S = 300;
const DAY_MS = 864e5;

export class BillingError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

export const stripeConfig = () => ({
  key: process.env.STRIPE_SECRET_KEY,
  secret: process.env.STRIPE_WEBHOOK_SECRET,
  price: process.env.STRIPE_PRICE_ID,
});

/** Stripe-Signature: `t=<unix>,v1=<hex HMAC-SHA256(secret, "t.payload")>`; rejects stale timestamps. */
export function verifyStripeSignature(raw: string, header: string | undefined, secret: string | undefined, nowS = Date.now() / 1000) {
  if (!secret || !header) return false;
  const parts = header.split(',').map((p) => p.split('=') as [string, string | undefined]);
  const t = parts.find(([k]) => k === 't')?.[1];
  if (!t || !/^\d+$/.test(t) || Math.abs(nowS - Number(t)) > TOLERANCE_S) return false;
  const expected = createHmac('sha256', secret).update(`${t}.${raw}`).digest();
  return parts.some(([k, v]) => k === 'v1' && /^[0-9a-f]{64}$/i.test(v ?? '') && timingSafeEqual(Buffer.from(v!, 'hex'), expected));
}

/** Creates a subscription Checkout session for `studentId`. Under-18 students cannot pay: a linked parent must. */
export async function createCheckout(db: Db, callerId: string, studentId: string, origin: string, fetchFn: typeof fetch = fetch) {
  const { key, price } = stripeConfig();
  if (!key || !price) throw new BillingError(503, 'BILLING_NOT_CONFIGURED');
  if (callerId === studentId) {
    const b = await birthDateOf(db, studentId);
    if (!b || ageOn(b) < 18) throw new BillingError(403, 'MINOR_CANNOT_PAY'); // architecture §6
  } else if (!(await isParentOf(db, callerId, studentId))) throw new BillingError(403, 'NOT_PARENT_OF_STUDENT');
  const form = new URLSearchParams({
    mode: 'subscription',
    'line_items[0][price]': price,
    'line_items[0][quantity]': '1',
    client_reference_id: studentId,
    success_url: `${origin}/billing/success`,
    cancel_url: `${origin}/billing/cancel`,
  });
  const res = await fetchFn('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form,
  });
  const out = z.object({ url: z.string().url() }).safeParse(await res.json().catch(() => null));
  if (!res.ok || !out.success) throw new BillingError(502, 'STRIPE_ERROR');
  return { url: out.data.url };
}

const sec = z.number().int().positive();
const handled = {
  'checkout.session.completed': z.object({ client_reference_id: z.string().min(1), subscription: z.string().min(1) }),
  // shortcut: handles Stripe API <=2025-03-31 (top-level `subscription`) and >=2025-03-31.basil (`parent.subscription_details.subscription`); period end from lines.data[].period.end in both, upgrade if Stripe moves it again
  'invoice.paid': z
    .object({
      subscription: z.string().min(1).optional(),
      parent: z.object({ subscription_details: z.object({ subscription: z.string().min(1) }).nullish() }).nullish(),
      lines: z.object({ data: z.array(z.object({ period: z.object({ end: sec }) })).min(1) }),
    })
    .transform((o, ctx) => {
      const subscriptionId = o.subscription ?? o.parent?.subscription_details?.subscription;
      if (!subscriptionId) ctx.addIssue({ code: 'custom', message: 'no subscription' });
      return { subscriptionId: subscriptionId ?? '', periodEnd: Math.max(...o.lines.data.map((l) => l.period.end)) };
    }),
  // basil moved current_period_end onto items.data[]; use the latest item end when the top-level one is absent
  'customer.subscription.deleted': z
    .object({
      id: z.string().min(1),
      current_period_end: sec.optional(),
      items: z.object({ data: z.array(z.object({ current_period_end: sec.optional() })) }).optional(),
    })
    .transform((o) => {
      const ends = (o.items?.data ?? []).flatMap((i) => (i.current_period_end ? [i.current_period_end] : []));
      return { id: o.id, current_period_end: o.current_period_end ?? (ends.length ? Math.max(...ends) : undefined) };
    }),
} as const;
const envelope = z.object({ id: z.string().min(1), type: z.string(), data: z.object({ object: z.unknown() }) });

/** `extend` never shortens an existing entitlement (greatest); cancellation sets it exactly. */
async function setValidUntil(db: Pick<Db, 'update' | 'insert'>, userId: string, validUntil: Date, extend = true) {
  const set = extend ? sql`greatest(${entitlement.validUntil}, ${validUntil.toISOString()}::timestamptz)` : validUntil;
  const upd = await db.update(entitlement).set({ validUntil: set }).where(eq(entitlement.userId, userId)).returning({ id: entitlement.id });
  if (!upd.length) await db.insert(entitlement).values({ userId, plan: 'premium', validUntil });
}

/** Handles a signature-verified webhook body. Unknown event types are acknowledged; a replayed id changes nothing. */
export async function handleWebhook(db: Db, raw: string, now = new Date()) {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new BillingError(400, 'BAD_PAYLOAD');
  }
  const env = envelope.safeParse(json);
  if (!env.success) throw new BillingError(400, 'BAD_PAYLOAD');
  const { id, type } = env.data;
  if (!(type in handled)) return { handled: false };
  const kind = type as keyof typeof handled;
  const obj = handled[kind].safeParse(env.data.data.object);
  if (!obj.success) throw new BillingError(400, 'BAD_PAYLOAD');
  // one transaction: a failure rolls the event id back so Stripe's retry is processed
  return db.transaction(async (tx) => {
    const fresh = await tx.insert(stripeEvent).values({ id }).onConflictDoNothing().returning({ id: stripeEvent.id });
    if (!fresh.length) return { handled: false };
    if (kind === 'checkout.session.completed') {
      const o = obj.data as z.infer<(typeof handled)['checkout.session.completed']>;
      await tx.insert(stripeSubscription).values({ id: o.subscription, userId: o.client_reference_id }).onConflictDoNothing();
      // shortcut: first period assumed 31 days until invoice.paid sets the exact end, upgrade by fetching the subscription
      await setValidUntil(tx, o.client_reference_id, new Date(now.getTime() + 31 * DAY_MS));
      return { handled: true };
    }
    let sub: string;
    let end: number | undefined;
    if (kind === 'invoice.paid') {
      const o = obj.data as z.infer<(typeof handled)['invoice.paid']>;
      sub = o.subscriptionId;
      end = o.periodEnd;
    } else {
      const o = obj.data as z.infer<(typeof handled)['customer.subscription.deleted']>;
      sub = o.id;
      end = o.current_period_end;
    }
    const [row] = await tx.select().from(stripeSubscription).where(eq(stripeSubscription.id, sub));
    // out-of-order delivery: throwing rolls back the event id so Stripe retries after checkout.session.completed
    // shortcut: invoices for subscriptions outside this app also 409 and retry ~3 days, upgrade by checking the subscription's price id / metadata
    if (!row) {
      // deletion of a subscription we never stored: acknowledge (event id stays stored), nothing to revoke
      if (kind === 'customer.subscription.deleted') return { handled: false };
      throw new BillingError(409, 'UNKNOWN_SUBSCRIPTION');
    }
    await setValidUntil(tx, row.userId, end ? new Date(end * 1000) : now, kind !== 'customer.subscription.deleted');
    return { handled: true };
  });
}
