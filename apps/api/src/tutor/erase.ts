import { eq } from 'drizzle-orm';
import type { Db } from '../db';
import { explanation, use } from './schema';

/** GDPR erasure: what the student opened, and what was written about their own words. Idempotent. */
export async function eraseUser(db: Db, userId: string) {
  await db.transaction(async (tx) => {
    await tx.delete(use).where(eq(use.userId, userId));
    await tx.delete(explanation).where(eq(explanation.userId, userId));
  });
}
