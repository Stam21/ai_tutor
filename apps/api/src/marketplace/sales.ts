import { randomUUID } from 'node:crypto';
import { and, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { birthDateOf, emailsOf, namesOf, peopleOf } from '../identity/directory';
import { defaultEmail, type SendEmail } from '../identity/email';
import { childrenOf, isParentOf, parentsOf } from '../identity/parent';
import { ageOn } from '../identity/profile';
import { cardsOf } from '../content/public';
import { tried } from '../practice/practice';
import { freeIds, onSale } from './access';
import { ledger, product, purchase, purchaseRequest, teacher, type ProductBody } from './schema';
import { BillingError, stripe } from './stripe';

type Tx = Pick<Db, 'select' | 'insert' | 'update' | 'delete'>;
type Purchase = typeof purchase.$inferSelect;

export const REFUND_DAYS = 14;
const REQUESTS_PER_DAY = 5;
const web = () => process.env.WEB_URL ?? 'http://localhost:3000';

/** The platform's part of the price, in percent. */
export const feePercent = (env = process.env) => {
  const n = Number(env.MARKETPLACE_FEE_PERCENT || 25);
  if (!(n >= 0 && n <= 50)) throw new Error('MARKETPLACE_FEE_PERCENT must be between 0 and 50');
  return n;
};
export const feeOf = (cents: number) => Math.round((cents * feePercent()) / 100);

export async function forSale(db: Db, productId: number) {
  const [r] = await db
    .select({ product, teacher })
    .from(product)
    .innerJoin(teacher, eq(teacher.id, product.teacherId))
    .where(and(eq(product.id, productId), onSale));
  return r ? { ...r, live: r.product.live! } : null;
}

const paid = (db: Tx, studentId: string, productId: number) =>
  db
    .select()
    .from(purchase)
    .where(
      and(
        eq(purchase.studentId, studentId),
        eq(purchase.productId, productId),
        eq(purchase.status, 'paid'),
      ),
    );

const isMinor = async (db: Db, userId: string) => {
  const born = await birthDateOf(db, userId);
  return !born || ageOn(born) < 18;
};

/** One payment for one product. Under 18 a linked parent pays. The money goes to the platform's account and the teacher's part is passed on. */
export async function buy(
  db: Db,
  buyerId: string,
  studentId: string,
  productId: number,
  fetchFn: typeof fetch = fetch,
) {
  if ((await peopleOf(db, [studentId])).get(studentId)?.role === 'parent')
    throw new BillingError(400, 'CHOOSE_CHILD');
  if (buyerId === studentId) {
    if (await isMinor(db, studentId)) throw new BillingError(403, 'MINOR_CANNOT_PAY');
  } else if (!(await isParentOf(db, buyerId, studentId)))
    throw new BillingError(403, 'NOT_PARENT_OF_STUDENT');
  const p = await forSale(db, productId);
  if (!p) throw new BillingError(404, 'NOT_FOR_SALE');
  if (p.teacher.userId === studentId) throw new BillingError(400, 'OWN_PRODUCT');
  if (!p.teacher.payouts || !p.teacher.stripeAccount)
    throw new BillingError(409, 'TEACHER_NOT_READY');
  if ((await paid(db, studentId, productId)).length) throw new BillingError(409, 'ALREADY_BOUGHT');
  const id = randomUUID();
  const { priceCents, title } = p.live;
  const feeCents = feeOf(priceCents);
  // stored first, so that the payment always finds it; an unpaid row means nothing
  await db.insert(purchase).values({
    ...{ id, productId, title, studentId, buyerId, feeCents, amountCents: priceCents },
  });
  const { url } = await stripe(
    'checkout/sessions',
    z.object({ url: z.url() }),
    {
      mode: 'payment',
      'payment_method_types[0]': 'card', // Apple Pay and Google Pay included; nothing that is paid days later
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'eur',
      'line_items[0][price_data][unit_amount]': String(priceCents),
      'line_items[0][price_data][product_data][name]': title,
      'payment_intent_data[application_fee_amount]': String(feeCents),
      'payment_intent_data[transfer_data][destination]': p.teacher.stripeAccount,
      'metadata[purchase]': id,
      locale: 'el',
      success_url: `${web()}/agora/mou?agora=${id}`,
      cancel_url: `${web()}/agora/${productId}`,
    },
    { fetchFn, once: id },
  );
  return { url };
}

async function enterLedger(tx: Tx, p: Purchase, kind: 'sale' | 'refund') {
  const sign = kind === 'sale' ? 1 : -1;
  const lines = {
    buyer: -p.amountCents,
    teacher: p.amountCents - p.feeCents,
    platform: p.feeCents,
  };
  await tx
    .insert(ledger)
    .values(
      Object.entries(lines).map(([account, cents]) => ({
        ...{ purchaseId: p.id, kind, account, amountCents: sign * cents },
      })),
    )
    .onConflictDoNothing();
}

export async function markPaid(tx: Tx, id: string, paymentIntent: string, now: Date) {
  const [p] = await tx
    .update(purchase)
    .set({ status: 'paid', paymentIntent, paidAt: now })
    .where(and(eq(purchase.id, id), eq(purchase.status, 'pending')))
    .returning();
  if (!p) return false;
  await enterLedger(tx, p, 'sale');
  await tx
    .delete(purchaseRequest)
    .where(
      and(eq(purchaseRequest.studentId, p.studentId), eq(purchaseRequest.productId, p.productId)),
    );
  return true;
}

async function markRefunded(tx: Tx, paymentIntent: string, now: Date) {
  const [p] = await tx
    .update(purchase)
    .set({ status: 'refunded', refundedAt: now })
    .where(
      and(
        eq(purchase.paymentIntent, paymentIntent),
        inArray(purchase.status, ['paid', 'disputed']),
      ),
    )
    .returning();
  if (!p) return false;
  await enterLedger(tx, p, 'refund');
  return true;
}

const session = z.object({
  payment_status: z.literal('paid'),
  payment_intent: z.string().min(1),
  metadata: z.object({ purchase: z.uuid() }),
});
const charge = z.object({ payment_intent: z.string().min(1), refunded: z.literal(true) });
const dispute = z.object({ payment_intent: z.string().min(1), status: z.string() });

/** What a Stripe event means for a product sale; null when it is not about one. */
// shortcut: a partial refund made by hand in Stripe is ignored, handle its amount when support starts giving them.
export function saleEvent(
  type: string,
  object: unknown,
): ((tx: Tx, now: Date) => Promise<boolean>) | null {
  if (type === 'checkout.session.completed') {
    const s = session.safeParse(object);
    return s.success
      ? (tx, now) => markPaid(tx, s.data.metadata.purchase, s.data.payment_intent, now)
      : null;
  }
  if (type === 'charge.refunded') {
    const c = charge.safeParse(object);
    return c.success ? (tx, now) => markRefunded(tx, c.data.payment_intent, now) : null;
  }
  if (type === 'charge.dispute.created' || type === 'charge.dispute.closed') {
    const d = dispute.safeParse(object);
    if (!d.success) return null;
    const { payment_intent, status } = d.data;
    if (type === 'charge.dispute.closed' && status === 'lost')
      return (tx, now) => markRefunded(tx, payment_intent, now);
    // no access while the bank decides
    const [from, to] =
      type === 'charge.dispute.created' ? ['paid', 'disputed'] : ['disputed', 'paid'];
    return async (tx) => {
      const r = await tx
        .update(purchase)
        .set({ status: to })
        .where(and(eq(purchase.paymentIntent, payment_intent), eq(purchase.status, from)))
        .returning({ id: purchase.id });
      return r.length > 0;
    };
  }
  return null;
}

// ---- refunds ----

/** The buyer may take the money back for some days, as long as no paid exercise of the teacher has been tried. */
async function refundable(db: Db, p: Purchase, live: ProductBody, now: Date) {
  if (p.status !== 'paid' || !p.paidAt || +now - +p.paidAt > REFUND_DAYS * 864e5) return false;
  if ((await paid(db, p.studentId, p.productId)).length > 1) return true; // paid twice by mistake
  const free = freeIds(live);
  const ids = live.sections.flatMap((s) => s.exercises).filter((id) => !free.includes(id));
  const [cards, done] = [await cardsOf(db, ids), await tried(db, p.studentId)];
  return !ids.some((id) => cards.get(id)?.ownerId && done.has(id));
}

/** `byStaff` skips the rules. The purchase changes when Stripe's event arrives. */
export async function refundPurchase(
  db: Db,
  userId: string,
  id: string,
  { byStaff = false, fetchFn = fetch as typeof fetch, now = new Date() } = {},
) {
  const [r] = await db
    .select({ p: purchase, live: product.live })
    .from(purchase)
    .innerJoin(product, eq(product.id, purchase.productId))
    .where(eq(purchase.id, id));
  if (!r || (!byStaff && r.p.buyerId !== userId)) throw new BillingError(404, 'NO_PURCHASE');
  if (r.p.status !== 'paid' || !r.p.paymentIntent) throw new BillingError(409, 'NOT_PAID');
  if (!byStaff && !(await refundable(db, r.p, r.live!, now)))
    throw new BillingError(409, 'NOT_REFUNDABLE');
  await stripe(
    'refunds',
    z.object({ id: z.string() }),
    {
      payment_intent: r.p.paymentIntent,
      reverse_transfer: 'true',
      refund_application_fee: 'true',
    },
    { fetchFn, once: `refund-${id}` },
  );
}

// ---- the student asks a parent ----

export async function askParent(
  db: Db,
  studentId: string,
  productId: number,
  sendEmail: SendEmail = defaultEmail,
) {
  if (!(await isMinor(db, studentId))) throw new BillingError(400, 'NOT_MINOR');
  const p = await forSale(db, productId);
  if (!p) throw new BillingError(404, 'NOT_FOR_SALE');
  if ((await paid(db, studentId, productId)).length) throw new BillingError(409, 'ALREADY_BOUGHT');
  const parents = await parentsOf(db, studentId);
  if (!parents.length) throw new BillingError(409, 'NO_PARENT');
  const recent = await db
    .select({ id: purchaseRequest.productId })
    .from(purchaseRequest)
    .where(
      and(
        eq(purchaseRequest.studentId, studentId),
        gte(purchaseRequest.createdAt, new Date(Date.now() - 864e5)),
      ),
    );
  if (recent.length >= REQUESTS_PER_DAY) throw new BillingError(429, 'TOO_MANY_REQUESTS');
  const fresh = await db
    .insert(purchaseRequest)
    .values({ studentId, productId })
    .onConflictDoNothing()
    .returning();
  if (!fresh.length) return; // the parent has the email already
  const name = (await namesOf(db, [studentId])).get(studentId) ?? '';
  for (const to of (await emailsOf(db, parents)).values())
    await sendEmail(
      to,
      'Το παιδί σας ζητά μια αγορά',
      `Το παιδί σας (${name}) ζητά το «${p.live.title}», ${(p.live.priceCents / 100).toFixed(2).replace('.', ',')} €.\n` +
        `Για να το δείτε ή να το απορρίψετε: ${web()}/agora/mou`,
    ).catch((e: Error) => console.error('[market] email failed:', e.name)); // the request is also on the parent's page
}

export async function dropRequest(db: Db, userId: string, studentId: string, productId: number) {
  if (userId !== studentId && !(await isParentOf(db, userId, studentId)))
    throw new BillingError(404, 'NO_REQUEST');
  await db
    .delete(purchaseRequest)
    .where(and(eq(purchaseRequest.studentId, studentId), eq(purchaseRequest.productId, productId)));
}

/** What the person bought or may open, and what their children ask for. */
export async function myPurchases(db: Db, userId: string, now = new Date()) {
  const children = await childrenOf(db, userId);
  const rows = await db
    .select({ p: purchase, live: product.live })
    .from(purchase)
    .innerJoin(product, eq(product.id, purchase.productId))
    .where(
      and(
        inArray(purchase.studentId, [userId, ...children]),
        inArray(purchase.status, ['paid', 'disputed', 'refunded']),
      ),
    )
    .orderBy(desc(purchase.paidAt));
  const asked = await db
    .select({ r: purchaseRequest, live: product.live })
    .from(purchaseRequest)
    .innerJoin(product, eq(product.id, purchaseRequest.productId))
    .innerJoin(teacher, eq(teacher.id, product.teacherId))
    .where(and(inArray(purchaseRequest.studentId, [userId, ...children]), onSale));
  const names = await namesOf(db, children);
  return {
    refundDays: REFUND_DAYS,
    purchases: await Promise.all(
      rows.map(async ({ p, live }) => ({
        ...{ id: p.id, productId: p.productId, title: p.title, kind: live!.kind },
        ...{ status: p.status, paidAt: p.paidAt, child: names.get(p.studentId) ?? null },
        amountCents: p.buyerId === userId ? p.amountCents : null,
        refundable: p.buyerId === userId && (await refundable(db, p, live!, now)),
      })),
    ),
    requests: asked.map(({ r, live }) => ({
      ...{ productId: r.productId, title: live!.title, priceCents: live!.priceCents },
      ...{ studentId: r.studentId, child: names.get(r.studentId) ?? null },
    })),
  };
}

// ---- payouts ----

const accountShape = z.object({
  payouts_enabled: z.boolean().default(false),
  capabilities: z.object({ transfers: z.string().optional() }).default({}),
});

/** Stripe's own pages check who the teacher is and take the bank account. We only keep the account id. */
export async function payoutLink(db: Db, userId: string, fetchFn: typeof fetch = fetch) {
  const [t] = await db.select().from(teacher).where(eq(teacher.userId, userId));
  if (t?.status !== 'approved') throw new BillingError(403, 'NOT_APPROVED');
  let account = t.stripeAccount;
  if (!account) {
    const made = await stripe(
      'accounts',
      z.object({ id: z.string().min(1) }),
      {
        type: 'express',
        country: 'GR',
        'capabilities[transfers][requested]': 'true',
        'metadata[teacher]': String(t.id),
      },
      { fetchFn, once: `teacher-${t.id}` },
    );
    account = made.id;
    await db.update(teacher).set({ stripeAccount: account }).where(eq(teacher.id, t.id));
  }
  return stripe(
    'account_links',
    z.object({ url: z.url() }),
    {
      account,
      type: 'account_onboarding',
      refresh_url: `${web()}/didasko`,
      return_url: `${web()}/didasko`,
    },
    { fetchFn },
  );
}

/** Asks Stripe whether the teacher can be paid. A failure keeps what we knew. */
export async function refreshPayouts(
  db: Db,
  t: typeof teacher.$inferSelect,
  fetchFn: typeof fetch = fetch,
) {
  if (!t.stripeAccount || t.payouts) return t.payouts;
  const a = await stripe(
    `accounts/${encodeURIComponent(t.stripeAccount)}`,
    accountShape,
    undefined,
    {
      fetchFn,
    },
  ).catch(() => null);
  const payouts = !!a && a.payouts_enabled && a.capabilities.transfers === 'active';
  if (payouts) await db.update(teacher).set({ payouts }).where(eq(teacher.id, t.id));
  return payouts;
}

// ---- numbers ----

/** Sales of one teacher per product. Never who bought. */
export async function salesOf(db: Db, teacherId: number) {
  const n = (s: string) => sql<number>`count(*) filter (where ${purchase.status} = ${s})::int`;
  return db
    .select({
      productId: purchase.productId,
      sold: n('paid'),
      refunded: n('refunded'),
      earnedCents: sql<number>`coalesce(sum(${purchase.amountCents} - ${purchase.feeCents}) filter (where ${purchase.status} = 'paid'), 0)::int`,
    })
    .from(purchase)
    .innerJoin(product, eq(product.id, purchase.productId))
    .where(eq(product.teacherId, teacherId))
    .groupBy(purchase.productId);
}

/** Every paid sale, for the accountant. No names of students. */
export async function allSales(db: Db, limit = 200) {
  return db
    .select({
      ...{ id: purchase.id, title: purchase.title, status: purchase.status },
      ...{ amountCents: purchase.amountCents, feeCents: purchase.feeCents },
      ...{ paidAt: purchase.paidAt, refundedAt: purchase.refundedAt },
      ...{ receiptMark: purchase.receiptMark, teacher: teacher.displayName },
    })
    .from(purchase)
    .innerJoin(product, eq(product.id, purchase.productId))
    .innerJoin(teacher, eq(teacher.id, product.teacherId))
    .where(inArray(purchase.status, ['paid', 'disputed', 'refunded']))
    .orderBy(desc(purchase.paidAt))
    .limit(limit);
}

/** What each teacher was paid in a year, from the ledger, for the yearly report to the tax office (DAC7). */
export async function yearlyIncome(db: Db, year: number) {
  const sum = (account: string) =>
    sql<number>`coalesce(sum(${ledger.amountCents}) filter (where ${ledger.account} = ${account}), 0)::int`;
  return db
    .select({
      ...{ teacher: teacher.displayName, legalName: teacher.legalName, afm: teacher.afm },
      sales: sql<number>`count(distinct ${ledger.purchaseId}) filter (where ${ledger.kind} = 'sale')::int`,
      teacherCents: sum('teacher'),
      platformCents: sum('platform'),
    })
    .from(ledger)
    .innerJoin(purchase, eq(purchase.id, ledger.purchaseId))
    .innerJoin(product, eq(product.id, purchase.productId))
    .innerJoin(teacher, eq(teacher.id, product.teacherId))
    .where(
      and(
        gte(ledger.createdAt, new Date(Date.UTC(year, 0, 1))),
        lt(ledger.createdAt, new Date(Date.UTC(year + 1, 0, 1))),
      ),
    )
    .groupBy(teacher.id)
    .orderBy(teacher.id);
}

export async function setReceipt(db: Db, id: string, mark: string) {
  const r = await db
    .update(purchase)
    .set({ receiptMark: mark })
    .where(and(eq(purchase.id, id), inArray(purchase.status, ['paid', 'refunded'])))
    .returning({ id: purchase.id });
  if (!r.length) throw new BillingError(404, 'NO_PURCHASE');
}
