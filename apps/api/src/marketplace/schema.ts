import { date, integer, pgSchema, primaryKey, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const marketplace = pgSchema('marketplace');

// user_id references identity: no cross-schema FK.
export const entitlement = marketplace.table('entitlement', {
  id: serial('id').primaryKey(),
  userId: text('user_id').notNull(),
  plan: text('plan').notNull(),
  validUntil: timestamp('valid_until').notNull(),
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
