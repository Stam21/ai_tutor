import { bigint, bigserial, integer, jsonb, pgSchema, text, timestamp } from 'drizzle-orm/pg-core';

export const events = pgSchema('events');

// Transactional outbox: written in the caller's transaction, read by independent consumers via consumer_offset.
export const outbox = events.table('outbox', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  type: text('type').notNull(),
  version: integer('version').notNull(),
  payload: jsonb('payload').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const consumerOffset = events.table('consumer_offset', {
  consumer: text('consumer').primaryKey(),
  lastId: bigint('last_id', { mode: 'number' }).notNull().default(0),
});
