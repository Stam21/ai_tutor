import {
  boolean,
  date,
  integer,
  pgSchema,
  primaryKey,
  serial,
  text,
  timestamp,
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
