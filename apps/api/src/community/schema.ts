import {
  type AnyPgColumn,
  boolean,
  index,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const community = pgSchema('community');
const createdAt = timestamp('created_at').notNull().defaultNow();

// User, exercise and chapter ids reference other modules: no cross-schema FKs.
export const profile = community.table('profile', {
  userId: text('user_id').primaryKey(),
  nickname: text('nickname').notNull(),
  nicknameKey: text('nickname_key').notNull().unique(), // lower case, no accents: Μαρία and μαρια are one name
  avatar: text('avatar').notNull(),
  subjects: text('subjects').array().notNull().default([]),
  showClass: boolean('show_class').notNull().default(false),
  showSubjects: boolean('show_subjects').notNull().default(true),
  showBadges: boolean('show_badges').notNull().default(true),
  showRating: boolean('show_rating').notNull().default(true),
  createdAt,
});

export const friendship = community.table(
  'friendship',
  {
    fromId: text('from_id').notNull(),
    toId: text('to_id').notNull(),
    accepted: boolean('accepted').notNull().default(false),
    createdAt,
  },
  (t) => [primaryKey({ columns: [t.fromId, t.toId] }), index('friendship_to_idx').on(t.toId)],
);

export const block = community.table(
  'block',
  { userId: text('user_id').notNull(), blockedId: text('blocked_id').notNull(), createdAt },
  (t) => [primaryKey({ columns: [t.userId, t.blockedId] }), index('block_to_idx').on(t.blockedId)],
);

export const studyGroup = community.table('study_group', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  ownerId: text('owner_id').notNull(),
  code: text('code').notNull().unique(),
  createdAt,
});

export const groupMember = community.table(
  'group_member',
  {
    groupId: text('group_id')
      .notNull()
      .references(() => studyGroup.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull(),
    createdAt,
  },
  (t) => [
    primaryKey({ columns: [t.groupId, t.userId] }),
    index('group_member_user_idx').on(t.userId),
  ],
);

// A question (threadId null) or an answer to one. In a group both are visible to its members only.
export const post = community.table(
  'post',
  {
    id: serial('id').primaryKey(),
    threadId: integer('thread_id').references((): AnyPgColumn => post.id, { onDelete: 'cascade' }),
    groupId: text('group_id').references(() => studyGroup.id, { onDelete: 'cascade' }),
    authorId: text('author_id'), // null after account erasure
    subject: text('subject'),
    chapterId: integer('chapter_id'),
    exerciseId: integer('exercise_id'),
    title: text('title').notNull().default(''),
    body: text('body').notNull(),
    image: text('image'), // address of the picture
    status: text('status').notNull().default('visible'), // visible | held | removed
    acceptedId: integer('accepted_id'),
    search: text('search').notNull().default(''),
    createdAt,
  },
  (t) => [
    index('post_thread_idx').on(t.threadId, t.id),
    index('post_subject_idx').on(t.subject, t.chapterId, t.id),
    index('post_exercise_idx').on(t.exerciseId),
    index('post_group_idx').on(t.groupId, t.id),
    index('post_author_idx').on(t.authorId, t.createdAt),
  ],
);

export const vote = community.table(
  'vote',
  {
    postId: integer('post_id')
      .notNull()
      .references(() => post.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull(),
  },
  (t) => [primaryKey({ columns: [t.postId, t.userId] }), index('vote_user_idx').on(t.userId)],
);

export const message = community.table(
  'message',
  {
    id: serial('id').primaryKey(),
    fromId: text('from_id').notNull(),
    toId: text('to_id').notNull(),
    body: text('body').notNull(),
    removed: boolean('removed').notNull().default(false),
    readAt: timestamp('read_at'),
    createdAt,
  },
  (t) => [
    index('message_from_idx').on(t.fromId, t.toId, t.id),
    index('message_to_idx').on(t.toId, t.fromId, t.id),
  ],
);

// The moderators' queue: reports by members, text or pictures held by the filter, and appeals.
export const report = community.table(
  'report',
  {
    id: serial('id').primaryKey(),
    kind: text('kind').notNull(), // post | message | profile | group | chat
    targetId: text('target_id').notNull(),
    subjectId: text('subject_id'), // who wrote it
    reporterId: text('reporter_id'), // null: the filter
    reason: text('reason').notNull(),
    note: text('note').notNull().default(''),
    quote: text('quote').notNull().default(''), // the text as it was, so a later edit changes nothing
    decision: text('decision'), // null while open; keep | remove | strike | ban
    decidedBy: text('decided_by'),
    decidedAt: timestamp('decided_at'),
    createdAt,
  },
  (t) => [
    index('report_open_idx').on(t.decidedAt, t.id),
    index('report_target_idx').on(t.kind, t.targetId),
    uniqueIndex('report_once_idx').on(t.kind, t.targetId, t.reporterId),
  ],
);

export const sanction = community.table(
  'sanction',
  {
    id: serial('id').primaryKey(),
    userId: text('user_id').notNull(),
    kind: text('kind').notNull(), // strike | mute | ban
    reportId: integer('report_id'),
    until: timestamp('until'), // null: a strike, or a ban without an end
    lifted: boolean('lifted').notNull().default(false),
    createdAt,
  },
  (t) => [index('sanction_user_idx').on(t.userId)],
);

export const auditLog = community.table('audit_log', {
  id: serial('id').primaryKey(),
  actorId: text('actor_id').notNull(),
  subjectId: text('subject_id'), // null after account erasure
  action: text('action').notNull(),
  target: text('target').notNull(),
  createdAt,
});

export const notification = community.table(
  'notification',
  {
    id: serial('id').primaryKey(),
    userId: text('user_id').notNull(),
    kind: text('kind').notNull(),
    fromId: text('from_id'), // the member who caused it
    data: jsonb('data').$type<Record<string, string | number>>().notNull().default({}),
    readAt: timestamp('read_at'),
    outsideAt: timestamp('outside_at'), // when push and email were considered; once per notice
    createdAt,
  },
  (t) => [
    index('notification_user_idx').on(t.userId, t.id),
    index('notification_from_idx').on(t.fromId),
  ],
);

/** What a member wants to hear about outside the app. No row: nothing. */
export const outsidePrefs = community.table('outside_prefs', {
  userId: text('user_id').primaryKey(),
  push: text('push').array().notNull(), // topics
  email: text('email').array().notNull(),
  quietFrom: integer('quiet_from').notNull(), // hours in Greece
  quietTo: integer('quiet_to').notNull(),
  emailedAt: timestamp('emailed_at'),
  savedAt: timestamp('saved_at').notNull(),
});

export const pushDevice = community.table(
  'push_device',
  {
    endpoint: text('endpoint').primaryKey(),
    userId: text('user_id').notNull(),
    keys: jsonb('keys').$type<{ p256dh: string; auth: string }>().notNull(),
    createdAt,
  },
  (t) => [index('push_device_user_idx').on(t.userId)],
);
