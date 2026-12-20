import { eq } from 'drizzle-orm';
import type { Db } from '../db';
import { attempt, bookmark, note, session } from './schema';

/** GDPR erasure: removes every practice row of the user (reveals cascade from attempts). Idempotent. */
export async function eraseUser(db: Db, userId: string) {
  await db.transaction(async (tx) => {
    await tx.delete(attempt).where(eq(attempt.userId, userId));
    await tx.delete(session).where(eq(session.userId, userId));
    await tx.delete(bookmark).where(eq(bookmark.userId, userId));
    await tx.delete(note).where(eq(note.userId, userId));
  });
}
