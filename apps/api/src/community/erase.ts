import { eq, or } from 'drizzle-orm';
import type { Db } from '../db';
import { dropPosts, leave } from './posts';
import {
  auditLog,
  block,
  friendship,
  groupMember,
  message,
  notification,
  outsidePrefs,
  post,
  profile,
  pushDevice,
  report,
  sanction,
  vote,
} from './schema';

/** GDPR erasure: everything the member wrote or did. Answers of others under their questions stay. Idempotent. */
export async function eraseUser(db: Db, userId: string) {
  const mine = await db.select().from(post).where(eq(post.authorId, userId));
  await dropPosts(db, mine);
  const groups = await db.select().from(groupMember).where(eq(groupMember.userId, userId));
  for (const g of groups) await leave(db, userId, g.groupId);
  await db.transaction(async (tx) => {
    await tx.delete(vote).where(eq(vote.userId, userId));
    await tx.delete(message).where(or(eq(message.fromId, userId), eq(message.toId, userId)));
    await tx
      .delete(friendship)
      .where(or(eq(friendship.fromId, userId), eq(friendship.toId, userId)));
    await tx.delete(block).where(or(eq(block.userId, userId), eq(block.blockedId, userId)));
    await tx
      .delete(notification)
      .where(or(eq(notification.userId, userId), eq(notification.fromId, userId)));
    await tx.delete(report).where(eq(report.subjectId, userId));
    await tx.update(report).set({ reporterId: null }).where(eq(report.reporterId, userId));
    await tx.delete(sanction).where(eq(sanction.userId, userId));
    await tx.update(auditLog).set({ subjectId: null }).where(eq(auditLog.subjectId, userId));
    await tx.delete(outsidePrefs).where(eq(outsidePrefs.userId, userId));
    await tx.delete(pushDevice).where(eq(pushDevice.userId, userId));
    await tx.delete(profile).where(eq(profile.userId, userId));
  });
}
