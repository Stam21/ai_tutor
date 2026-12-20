import {
  index,
  bigint,
  bigserial,
  integer,
  jsonb,
  pgSchema,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const events = pgSchema('events');

// Transactional outbox: written in the caller's transaction, read by independent consumers via consumer_offset.
export const outbox = events.table(
  'outbox',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    type: text('type').notNull(),
    version: integer('version').notNull(),
    payload: jsonb('payload').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  // XP worker lookups (reveal since previous attempt, correct_100 count) by user without scanning payloads
  (t) => [
    index('outbox_type_user_idx').on(t.type, sql`(${t.payload}->>'user_id')`, t.id),
    index('outbox_correct_user_idx')
      .on(sql`(${t.payload}->>'user_id')`, t.id)
      .where(sql`${t.type} = 'exercise_attempted' and ${t.payload}->>'correct' = 'true'`),
  ],
);

export const consumerOffset = events.table('consumer_offset', {
  consumer: text('consumer').primaryKey(),
  lastId: bigint('last_id', { mode: 'number' }).notNull().default(0),
});
