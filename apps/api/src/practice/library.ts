import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { exerciseIdsByVersion } from '../content/public';
import { solvedVersionIds } from './practice';
import { attempt, bookmark, note } from './schema';

export const exerciseIdParam = z.coerce.number().int().positive();
export const noteInput = z.object({ body: z.string().max(2000) });
export const bookmarkInput = z.object({ exerciseId: z.number().int().positive() });

export async function addBookmark(db: Db, userId: string, exerciseId: number) {
  await db.insert(bookmark).values({ userId, exerciseId }).onConflictDoNothing();
}
export const removeBookmark = (db: Db, userId: string, exerciseId: number) =>
  db.delete(bookmark).where(and(eq(bookmark.userId, userId), eq(bookmark.exerciseId, exerciseId)));
export async function listBookmarks(db: Db, userId: string) {
  return (
    await db
      .select({ exerciseId: bookmark.exerciseId })
      .from(bookmark)
      .where(eq(bookmark.userId, userId))
      .orderBy(asc(bookmark.createdAt))
  ).map((r) => r.exerciseId);
}

export async function getNote(db: Db, userId: string, exerciseId: number) {
  const [n] = await db
    .select({ body: note.body, updatedAt: note.updatedAt })
    .from(note)
    .where(and(eq(note.userId, userId), eq(note.exerciseId, exerciseId)));
  return n ?? null;
}
export async function putNote(db: Db, userId: string, exerciseId: number, body: string) {
  await db
    .insert(note)
    .values({ userId, exerciseId, body })
    .onConflictDoUpdate({
      target: [note.userId, note.exerciseId],
      set: { body, updatedAt: new Date() },
    });
}

/** Exercise ids the user has solved at least once. */
export async function solved(db: Db, userId: string) {
  const versions = await solvedVersionIds(db, userId);
  return [...new Set((await exerciseIdsByVersion(db, [...new Set(versions)])).values())];
}

/** Exercise ids whose latest attempt by the user is wrong. Relies on the client-reported `correct` flag (see practice.controller shortcut). */
// shortcut: loads all the user's attempts and reduces in memory; use DISTINCT ON in SQL when attempt volume grows.
export async function mistakes(db: Db, userId: string) {
  const rows = await db
    .select({ v: attempt.exerciseVersionId, correct: attempt.correct })
    .from(attempt)
    .where(eq(attempt.userId, userId))
    .orderBy(asc(attempt.id));
  const ex = await exerciseIdsByVersion(db, [...new Set(rows.map((r) => r.v))]);
  const latest = new Map<number, boolean | null>();
  for (const r of rows) {
    const e = ex.get(r.v);
    if (e !== undefined) latest.set(e, r.correct);
  }
  return [...latest].filter(([, c]) => c === false).map(([e]) => e);
}
