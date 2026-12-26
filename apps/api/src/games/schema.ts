import type { EscapeDraft, escapeWork } from '@ai-tutor/content-schema/escape-draft';
import type { z } from 'zod';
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
} from 'drizzle-orm/pg-core';

export const games = pgSchema('games');

// One row per game-server process; a silent process means its matches are lost.
export const gameServer = games.table('server', {
  id: text('id').primaryKey(),
  lastSeen: timestamp('last_seen').notNull(),
});

// User ids, exercise ids and chapter ids reference other modules: no cross-schema FKs.
export const match = games.table(
  'match',
  {
    id: serial('id').primaryKey(),
    kind: text('kind').notNull(), // ranked | friend | bot
    status: text('status').notNull().default('active'), // active | finished | void
    subject: text('subject').notNull(),
    chapterId: integer('chapter_id'),
    serverId: text('server_id').notNull(),
    playerA: text('player_a'), // null after account erasure
    playerB: text('player_b'), // null for a bot, or after account erasure
    questions: jsonb('questions').$type<{ exerciseId: number; versionId: number }[]>().notNull(),
    scoreA: integer('score_a'),
    scoreB: integer('score_b'),
    deltaA: integer('delta_a'), // rating change; null when the match was not rated
    deltaB: integer('delta_b'),
    flags: text('flags').array().notNull().default([]), // fast_a | fast_b | farming
    startedAt: timestamp('started_at').notNull(),
    finishedAt: timestamp('finished_at'),
  },
  (t) => [
    index('match_player_a_idx').on(t.playerA, t.id),
    index('match_player_b_idx').on(t.playerB, t.id),
    index('match_status_idx').on(t.status),
  ],
);

export const matchAnswer = games.table(
  'match_answer',
  {
    matchId: integer('match_id')
      .notNull()
      .references(() => match.id, { onDelete: 'cascade' }),
    question: integer('question').notNull(), // 0-based position in the match
    player: integer('player').notNull(), // 0 = A, 1 = B
    userId: text('user_id'), // null for a bot
    versionId: integer('version_id').notNull(),
    answer: jsonb('answer'), // null = not answered in time, or a bot
    correct: boolean('correct').notNull(),
    ms: integer('ms').notNull(), // measured by the game server
    points: integer('points').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.question, t.player] }),
    index('match_answer_user_idx').on(t.userId),
    index('match_answer_version_idx').on(t.versionId),
  ],
);

export const rating = games.table(
  'rating',
  {
    userId: text('user_id').notNull(),
    subject: text('subject').notNull(),
    rating: integer('rating').notNull(),
    games: integer('games').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.subject] })],
);

// The rating at the player's last rated match of the month; past months stay as they are (the archive).
export const seasonRating = games.table(
  'season_rating',
  {
    season: text('season').notNull(), // YYYY-MM, Athens time
    subject: text('subject').notNull(),
    schoolClass: text('school_class').notNull(),
    userId: text('user_id').notNull(),
    rating: integer('rating').notNull(),
    games: integer('games').notNull(),
    wins: integer('wins').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.season, t.subject, t.userId] }),
    index('season_rating_board_idx').on(t.season, t.subject, t.schoolClass, t.rating),
  ],
);

// `draft` is what authors edit; players get `live`, the copy made when someone else published it.
export const escapeRoom = games.table('escape_room', {
  id: text('id').primaryKey(),
  draft: jsonb('draft').$type<z.infer<typeof escapeWork>>().notNull(),
  live: jsonb('live').$type<EscapeDraft>(),
  status: text('status').notNull().default('draft'), // draft | review | published | archived
  editedBy: text('edited_by').notNull(),
  updatedAt: timestamp('updated_at').notNull(),
});

export const escapeRun = games.table('escape_run', {
  id: text('id').primaryKey(), // made by the game server, so a repeated report is stored once
  roomId: text('room_id')
    .notNull()
    .references(() => escapeRoom.id),
  won: boolean('won').notNull(),
  ms: integer('ms').notNull(),
  hints: integer('hints').notNull(),
  wrong: integer('wrong').notNull(),
  team: integer('team').notNull(), // players
  finishedAt: timestamp('finished_at').notNull(),
});

export const escapePlayer = games.table(
  'escape_player',
  {
    runId: text('run_id')
      .notNull()
      .references(() => escapeRun.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull(),
    solved: integer('solved').notNull(),
    shared: integer('shared').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.runId, t.userId] }),
    index('escape_player_user_idx').on(t.userId),
  ],
);
