import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  serial,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';

export const marketplace = pgSchema('marketplace');

// user_id references identity: no cross-schema FK.
export const entitlement = marketplace.table('entitlement', {
  id: serial('id').primaryKey(),
  userId: text('user_id').notNull(),
  plan: text('plan').notNull(),
  validUntil: timestamp('valid_until').notNull(),
});

// Stripe event ids already handled: a replay is ignored.
export const stripeEvent = marketplace.table('stripe_event', {
  id: text('id').primaryKey(),
  receivedAt: timestamp('received_at').notNull().defaultNow(),
});

// Stripe subscription -> student, written at checkout so renewals and cancellations find the entitlement.
export const stripeSubscription = marketplace.table('stripe_subscription', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
});

// Subscriptions already deleted: a late checkout.session.completed for one of these grants nothing.
export const deletedSubscription = marketplace.table('deleted_subscription', {
  id: text('id').primaryKey(),
});

// shortcut: counters in Postgres, Redis later
export const dailyUsage = marketplace.table(
  'daily_usage',
  {
    userId: text('user_id').notNull(),
    day: date('day').notNull(), // Athens calendar date
    checks: integer('checks').notNull().default(0),
    fullSolutions: integer('full_solutions').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

// ---- teacher marketplace (docs/marketplace.md) ----

// One row per person who asked to sell. The tax number and the legal name are for administrators only.
export const teacher = marketplace.table('teacher', {
  id: serial('id').primaryKey(), // public address of the storefront
  userId: text('user_id').notNull().unique(),
  displayName: text('display_name').notNull(),
  bio: text('bio').notNull(),
  subjects: text('subjects').array().notNull(),
  qualifications: text('qualifications').notNull(),
  legalName: text('legal_name').notNull(),
  afm: text('afm').notNull(),
  employment: text('employment').notNull(), // freelance | private | public | other
  status: text('status').notNull().default('pending'), // pending | approved | rejected | suspended
  note: text('note'), // what the administrator answered
  stripeAccount: text('stripe_account'),
  payouts: boolean('payouts').notNull().default(false), // Stripe can send money to the account
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export type ProductBody = {
  kind: 'pack' | 'roadmap';
  subject: string;
  title: string;
  description: string;
  priceCents: number;
  free: number; // a pack's first exercises that everyone may open; a roadmap opens its first week
  sections: { title: string; goal: string; exercises: number[] }[];
};
export const product = marketplace.table(
  'product',
  {
    id: serial('id').primaryKey(),
    teacherId: integer('teacher_id')
      .notNull()
      .references(() => teacher.id),
    draft: jsonb('draft').$type<ProductBody>().notNull(),
    live: jsonb('live').$type<ProductBody>(), // the approved copy: what is sold and what buyers can open
    status: text('status').notNull().default('draft'), // draft | review | published | archived
    note: text('note'),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => [index('product_teacher_idx').on(t.teacherId)],
);

export const purchase = marketplace.table(
  'purchase',
  {
    id: text('id').primaryKey(),
    productId: integer('product_id')
      .notNull()
      .references(() => product.id),
    title: text('title').notNull(), // as sold
    studentId: text('student_id').notNull(),
    buyerId: text('buyer_id').notNull(), // the student or a parent
    amountCents: integer('amount_cents').notNull(),
    feeCents: integer('fee_cents').notNull(), // the platform's part
    status: text('status').notNull().default('pending'), // pending | paid | disputed | refunded
    paymentIntent: text('payment_intent').unique(),
    receiptMark: text('receipt_mark'), // myDATA number, typed in by an administrator
    createdAt: timestamp('created_at').notNull().defaultNow(),
    paidAt: timestamp('paid_at'),
    refundedAt: timestamp('refunded_at'),
  },
  (t) => [
    index('purchase_student_idx').on(t.studentId),
    index('purchase_product_idx').on(t.productId),
  ],
);

// Every movement is three lines that add up to zero. The key makes a second credit impossible.
export const ledger = marketplace.table(
  'ledger',
  {
    purchaseId: text('purchase_id')
      .notNull()
      .references(() => purchase.id),
    kind: text('kind').notNull(), // sale | refund
    account: text('account').notNull(), // buyer | teacher | platform
    amountCents: integer('amount_cents').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.purchaseId, t.kind, t.account] })],
);

// A student under 18 asks a parent to buy.
export const purchaseRequest = marketplace.table(
  'purchase_request',
  {
    studentId: text('student_id').notNull(),
    productId: integer('product_id')
      .notNull()
      .references(() => product.id),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.studentId, t.productId] })],
);

export const productReview = marketplace.table(
  'product_review',
  {
    id: serial('id').primaryKey(),
    productId: integer('product_id')
      .notNull()
      .references(() => product.id),
    userId: text('user_id').notNull(),
    rating: integer('rating').notNull(),
    text: text('text').notNull(),
    status: text('status').notNull(), // visible | held | removed
    reported: boolean('reported').notNull().default(false),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [unique().on(t.productId, t.userId)],
);
