import {
  boolean,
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

export const practice = pgSchema('practice');

// user_id and exercise_version_id reference other modules: no cross-schema FKs. No personal data beyond the user id.
// Retention of attempts/sessions is not implemented yet (architecture §6): define a deletion policy before launch.
export const session = practice.table('session', {
  id: serial('id').primaryKey(),
  userId: text('user_id').notNull(),
  startedAt: timestamp('started_at').notNull().defaultNow(),
});

// shortcut: plain table, not partitioned by month; partition when attempt volume needs it.
// (Postgres requires the partition key in every unique constraint, which would break the per-user idempotency key.)
export const attempt = practice.table(
  'attempt',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id').references(() => session.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull(),
    exerciseVersionId: integer('exercise_version_id').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    answer: jsonb('answer').notNull(),
    correct: boolean('correct'), // graded server-side in recordAttempt; null = ungraded
    timeSpentMs: integer('time_spent_ms').notNull(),
    hintsUsed: integer('hints_used').notNull().default(0),
    stepsRevealed: integer('steps_revealed').notNull().default(0),
    selfAssessment: text('self_assessment'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [
    unique('attempt_user_key_uq').on(t.userId, t.idempotencyKey),
    index('attempt_user_idx').on(t.userId, t.createdAt),
  ],
);

// One row per reveal. next_step rows carry step_index (0-based); the unique index stops a concurrent request from skipping or repeating a step.
export const reveal = practice.table(
  'reveal',
  {
    id: serial('id').primaryKey(),
    attemptId: integer('attempt_id')
      .notNull()
      .references(() => attempt.id, { onDelete: 'cascade' }),
    level: text('level').notNull(), // hint | next_step | full
    stepIndex: integer('step_index'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [unique('reveal_attempt_step_uq').on(t.attemptId, t.stepIndex)],
);

// exercise_id references content.exercise: no cross-schema FK.
export const bookmark = practice.table(
  'bookmark',
  {
    userId: text('user_id').notNull(),
    exerciseId: integer('exercise_id').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.exerciseId] })],
);

// Personal note, one per user and exercise; only ever queried by the owner's user id.
export const note = practice.table(
  'note',
  {
    userId: text('user_id').notNull(),
    exerciseId: integer('exercise_id').notNull(),
    body: text('body').notNull(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.exerciseId] })],
);
