import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Db } from '../db';
import { exercise, exerciseVersion, versionComment } from './schema';

/** GDPR erasure of a teacher: the exercises stay for those who bought them, without the person. Idempotent. */
export async function eraseUser(db: Db, userId: string) {
  const gone = `erased:${randomUUID()}`;
  await db.update(exercise).set({ ownerId: gone }).where(eq(exercise.ownerId, userId));
  await db
    .update(exerciseVersion)
    .set({ createdBy: gone })
    .where(eq(exerciseVersion.createdBy, userId));
  await db
    .update(versionComment)
    .set({ authorId: gone })
    .where(eq(versionComment.authorId, userId));
}
