import { boolean, pgSchema, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';

// Each module owns its own Postgres schema (architecture §1).
export const identity = pgSchema('identity');

const timestamps = {
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
};

// Better Auth core tables + our profile fields on user.
export const user = identity.table('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  role: text('role').notNull().default('student'),
  // birthDate/schoolType/schoolClass are null only while consentStatus = needs_profile (OAuth)
  birthDate: timestamp('birth_date', { mode: 'date' }),
  parentEmail: text('parent_email'),
  consentStatus: text('consent_status').notNull().default('not_required'),
  schoolType: text('school_type'),
  schoolClass: text('school_class'),
  orientationGroup: text('orientation_group'),
  ...timestamps,
});

export const session = identity.table('session', {
  id: text('id').primaryKey(),
  token: text('token').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  ...timestamps,
});

export const account = identity.table('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at'),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at'),
  scope: text('scope'),
  password: text('password'),
  ...timestamps,
});

export const verification = identity.table('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  ...timestamps,
});

// Parent → student links (architecture §6).
export const parentLink = identity.table(
  'parent_link',
  {
    parentId: text('parent_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    studentId: text('student_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.parentId, t.studentId] })],
);

// Only the SHA-256 of the token is stored.
export const parentLinkToken = identity.table('parent_link_token', {
  tokenHash: text('token_hash').primaryKey(),
  studentId: text('student_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at').notNull(),
});

// Parent consent links for under-15s. Only the SHA-256 of the token is stored.
export const consentToken = identity.table('consent_token', {
  tokenHash: text('token_hash').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at').notNull(),
});
