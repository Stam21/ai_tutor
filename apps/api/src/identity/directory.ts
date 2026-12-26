import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import type { Db } from '../db';
import { user } from './schema';

/** Identity's read API for other modules: school class (A/B/C) per user id. Users without a class are omitted. */
export async function schoolClassOf(db: Db, userIds: string[]): Promise<Map<string, string>> {
  if (!userIds.length) return new Map();
  const rows = await db
    .select({ id: user.id, c: user.schoolClass })
    .from(user)
    .where(inArray(user.id, userIds));
  return new Map(rows.flatMap((r) => (r.c ? [[r.id, r.c] as [string, string]] : [])));
}

/** Display names; unknown ids are omitted. */
export async function namesOf(db: Db, userIds: string[]): Promise<Map<string, string>> {
  if (!userIds.length) return new Map();
  const rows = await db
    .select({ id: user.id, n: user.name })
    .from(user)
    .where(inArray(user.id, userIds));
  return new Map(rows.map((r) => [r.id, r.n]));
}

/** Identity's read API for billing: birth date of a user (null when unknown or no such user). */
export async function birthDateOf(db: Db, userId: string): Promise<Date | null> {
  const [r] = await db.select({ b: user.birthDate }).from(user).where(eq(user.id, userId));
  return r?.b ?? null;
}

/** Subquery of user ids in a school class, for other modules to filter with in SQL (`inArray(col, usersInClass(db, c))`). */
export const usersInClass = (db: Db, schoolClass: string) =>
  db
    .select({ id: user.id })
    .from(user)
    .where(and(isNotNull(user.schoolClass), eq(user.schoolClass, schoolClass)));

/** Confirmed addresses to write to; everyone else is omitted. */
export async function emailsOf(db: Db, userIds: string[]): Promise<Map<string, string>> {
  if (!userIds.length) return new Map();
  const rows = await db
    .select({ id: user.id, email: user.email })
    .from(user)
    .where(and(inArray(user.id, userIds), eq(user.emailVerified, true)));
  return new Map(rows.map((r) => [r.id, r.email]));
}

export type Person = Pick<
  typeof user.$inferSelect,
  'id' | 'name' | 'role' | 'birthDate' | 'schoolClass' | 'consentStatus'
>;
/** Identity's read API for the community: what decides who may take part. Never send these fields to other members. */
export async function peopleOf(db: Db, userIds: string[]): Promise<Map<string, Person>> {
  if (!userIds.length) return new Map();
  const { id, name, role, birthDate, schoolClass, consentStatus } = user;
  const rows = await db
    .select({ id, name, role, birthDate, schoolClass, consentStatus })
    .from(user)
    .where(inArray(id, userIds));
  return new Map(rows.map((r) => [r.id, r]));
}
