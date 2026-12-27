import {
  date,
  doublePrecision,
  index,
  integer,
  pgSchema,
  primaryKey,
  serial,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';

export const progress = pgSchema('progress');

// user_id, objective_id and exercise_id reference other modules: no cross-schema FKs. No personal data beyond the user id.
export const mastery = progress.table(
  'mastery',
  {
    userId: text('user_id').notNull(),
    objectiveId: integer('objective_id').notNull(),
    pKnown: doublePrecision('p_known').notNull(),
    attempts: integer('attempts').notNull().default(0),
    correct: integer('correct').notNull().default(0),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.objectiveId] })],
);

export const itemRating = progress.table('item_rating', {
  exerciseId: integer('exercise_id').primaryKey(),
  elo: doublePrecision('elo').notNull().default(1500),
  n: integer('n').notNull().default(0),
});

// One row per parent and ISO week: insert-or-skip makes the weekly digest idempotent across restarts and instances.
export const digestSent = progress.table(
  'digest_sent',
  {
    parentId: text('parent_id').notNull(),
    week: text('week').notNull(),
    sentAt: timestamp('sent_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.parentId, t.week] })],
);

export const dailyActivity = progress.table(
  'daily_activity',
  {
    userId: text('user_id').notNull(),
    day: date('day').notNull(),
    ms: integer('ms').notNull().default(0),
    attempts: integer('attempts').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

// event_id is unique so replaying an event never awards XP twice.
export const xpLedger = progress.table(
  'xp_ledger',
  {
    id: serial('id').primaryKey(),
    userId: text('user_id').notNull(),
    eventId: text('event_id').notNull(),
    xp: integer('xp').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [
    unique('xp_ledger_event_uq').on(t.eventId),
    index('xp_ledger_user_idx').on(t.userId, t.createdAt),
  ],
);

export const userBadge = progress.table(
  'user_badge',
  {
    userId: text('user_id').notNull(),
    badge: text('badge').notNull(),
    earnedAt: timestamp('earned_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.badge] })],
);

/** The code in a student's invitation link. */
export const invite = progress.table('invite', {
  userId: text('user_id').primaryKey(),
  code: text('code').notNull().unique(),
});

/** Who came through whose link. Both get XP once the friend has practised on enough days (invite.ts). */
export const referral = progress.table(
  'referral',
  {
    id: serial('id').primaryKey(),
    userId: text('user_id').notNull().unique(),
    inviterId: text('inviter_id').notNull(),
    rewardedAt: timestamp('rewarded_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('referral_inviter_idx').on(t.inviterId)],
);
