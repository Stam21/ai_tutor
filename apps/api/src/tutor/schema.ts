import {
  boolean,
  date,
  index,
  integer,
  pgSchema,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const tutor = pgSchema('tutor');

// Everything the AI wrote for students. Shared by all who ask the same thing; user_id is set when it is about someone's own words.
export const explanation = tutor.table(
  'explanation',
  {
    id: serial('id').primaryKey(),
    key: text('key').notNull().unique(), // hash of all that shaped the answer
    kind: text('kind').notNull(), // step | mistake | feedback
    exerciseVersionId: integer('exercise_version_id').notNull(),
    userId: text('user_id'),
    text: text('text').notNull(),
    model: text('model').notNull(),
    tokensIn: integer('tokens_in').notNull(),
    tokensOut: integer('tokens_out').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('explanation_created_idx').on(t.createdAt)],
);

// One row per explanation a student opened: the daily limit and their opinion of it. No explanation yet = being written.
export const use = tutor.table(
  'use',
  {
    id: serial('id').primaryKey(),
    userId: text('user_id').notNull(),
    day: date('day').notNull(), // Athens calendar date
    explanationId: integer('explanation_id').references(() => explanation.id, {
      onDelete: 'cascade',
    }),
    helpful: boolean('helpful'),
  },
  (t) => [
    index('use_user_day_idx').on(t.userId, t.day),
    index('use_explanation_idx').on(t.explanationId),
  ],
);
