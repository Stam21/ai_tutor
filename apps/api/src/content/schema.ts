import {
  index,
  integer,
  jsonb,
  pgSchema,
  serial,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';

// Each module owns its own Postgres schema (architecture §1).
export const content = pgSchema('content');

// subject is a curriculum slug and objective_id a curriculum id: no cross-schema FKs (modules don't share tables).
export const exercise = content.table(
  'exercise',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    subject: text('subject').notNull(),
    difficulty: integer('difficulty').notNull(),
    source: text('source'),
    tags: text('tags').array().notNull().default([]),
    license: text('license'),
    // The teacher who sells it (identity user id); null = the platform's own. A teacher's exercise is in no public list.
    ownerId: text('owner_id'),
    year: integer('year'), // exam year of past papers
    searchText: text('search_text'), // normalizeGreek(title + statement), set on publish
    status: text('status').notNull().default('draft'), // draft | review | published | archived
    // The published version students see; null until first publish. No FK (versions reference exercise).
    currentVersionId: integer('current_version_id'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => [
    index('exercise_subject_idx').on(t.subject),
    index('exercise_owner_idx').on(t.ownerId),
    index('exercise_search_trgm_idx').using('gin', t.searchText.op('gin_trgm_ops')),
  ],
);

// Rows with published_at set are immutable; edits insert a new row.
export const exerciseVersion = content.table(
  'exercise_version',
  {
    id: serial('id').primaryKey(),
    exerciseId: integer('exercise_id')
      .notNull()
      .references(() => exercise.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    body: jsonb('body').notNull(),
    solution: jsonb('solution').notNull(),
    answerSpec: jsonb('answer_spec').notNull(),
    publishedAt: timestamp('published_at'),
    createdBy: text('created_by'), // identity user id, no cross-schema FK; null for legacy rows
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [unique().on(t.exerciseId, t.version)],
);

export const versionComment = content.table('version_comment', {
  id: serial('id').primaryKey(),
  versionId: integer('version_id')
    .notNull()
    .references(() => exerciseVersion.id, { onDelete: 'cascade' }),
  authorId: text('author_id').notNull(),
  text: text('text').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const exerciseObjective = content.table(
  'exercise_objective',
  {
    exerciseId: integer('exercise_id')
      .notNull()
      .references(() => exercise.id, { onDelete: 'cascade' }),
    objectiveId: integer('objective_id').notNull(),
  },
  (t) => [unique().on(t.exerciseId, t.objectiveId)],
);

export const media = content.table('media', {
  id: text('id').primaryKey(), // referenced by image blocks (mediaId)
  url: text('url').notNull(),
  mimeType: text('mime_type').notNull(),
  alt: text('alt'),
  width: integer('width'),
  height: integer('height'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});
