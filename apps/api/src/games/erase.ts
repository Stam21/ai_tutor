import { eq } from 'drizzle-orm';
import type { Db } from '../db';
import { escapePlayer, match, matchAnswer, rating, seasonRating } from './schema';

/** GDPR erasure: removes the user's answers and ratings; the opponent keeps the match without its other player. Idempotent. */
export async function eraseUser(db: Db, userId: string) {
  await db.transaction(async (tx) => {
    await tx.delete(matchAnswer).where(eq(matchAnswer.userId, userId));
    await tx.delete(rating).where(eq(rating.userId, userId));
    await tx.delete(seasonRating).where(eq(seasonRating.userId, userId));
    await tx.delete(escapePlayer).where(eq(escapePlayer.userId, userId));
    await tx.update(match).set({ playerA: null }).where(eq(match.playerA, userId));
    await tx.update(match).set({ playerB: null }).where(eq(match.playerB, userId));
  });
}
