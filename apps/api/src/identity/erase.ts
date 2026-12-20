import { eq, or, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { Db } from '../db';
import { user, verification } from './schema';

/** Deletes the user row (cascades sessions, accounts, links, tokens) and their verification rows. Idempotent. */
export async function eraseUser(db: Db, userId: string) {
  const [u] = await db.select({ email: user.email }).from(user).where(eq(user.id, userId));
  await db.transaction(async (tx) => {
    if (u) {
      const has = (c: AnyPgColumn) => sql`position(lower(${u.email}) in lower(${c})) > 0`;
      await tx
        .delete(verification)
        .where(or(has(verification.identifier), has(verification.value)));
    }
    await tx.delete(user).where(eq(user.id, userId));
  });
}
