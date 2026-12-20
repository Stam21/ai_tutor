import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { ageOn, CONSENT_AGE } from './profile';
import { WEB_URL } from './consent';
import type { SendEmail } from './email';
import { parentLink, parentLinkToken, user } from './schema';

const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const COOLDOWN_MS = 10 * 60 * 1000;
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

/** Emails a single-use link to the address the student gives. Students 15+ only; one request per cooldown. */
export async function requestParentLink(
  db: Db,
  sendEmail: SendEmail,
  studentId: string,
  rawParentEmail: unknown,
) {
  const parsed = z.email().safeParse(rawParentEmail);
  if (!parsed.success) return { ok: false as const, error: 'Μη έγκυρο email γονέα/κηδεμόνα.' };
  const parentEmail = parsed.data.trim().toLowerCase();
  const [s] = await db.select().from(user).where(eq(user.id, studentId));
  if (!s || s.role !== 'student') return { ok: false as const, error: 'Μη έγκυρος λογαριασμός.' };
  if (!s.birthDate || ageOn(s.birthDate) < CONSENT_AGE)
    return { ok: false as const, error: 'Διαθέσιμο από την ηλικία των 15.' };
  if (parentEmail === s.email.trim().toLowerCase())
    return { ok: false as const, error: 'Το email πρέπει να είναι διαφορετικό από το δικό σου.' };
  // creation time = expiresAt - TTL, so no extra column
  const recent = await db
    .select()
    .from(parentLinkToken)
    .where(
      and(
        eq(parentLinkToken.studentId, studentId),
        gt(parentLinkToken.expiresAt, new Date(Date.now() + TTL_MS - COOLDOWN_MS)),
      ),
    );
  if (recent.length)
    return { ok: false as const, error: 'Περίμενε λίγα λεπτά πριν ζητήσεις νέο σύνδεσμο.' };
  await db.delete(parentLinkToken).where(eq(parentLinkToken.studentId, studentId));
  const token = randomBytes(32).toString('base64url');
  await db
    .insert(parentLinkToken)
    .values({ tokenHash: hash(token), studentId, expiresAt: new Date(Date.now() + TTL_MS) });
  try {
    await sendEmail(
      parentEmail,
      'Σύνδεση γονέα με λογαριασμό μαθητή',
      `Το παιδί σας (${s.name}) ζήτησε να συνδέσετε τον λογαριασμό σας για να βλέπετε την πρόοδό του:\n` +
        `${WEB_URL()}/goneis/syndesi?token=${token}\n\nΟ σύνδεσμος λήγει σε 7 ημέρες.`,
    );
  } catch {
    // drop the token so the failed send does not start the cooldown; the student can retry
    await db.delete(parentLinkToken).where(eq(parentLinkToken.studentId, studentId));
    return { ok: false as const, error: 'Δεν στάλθηκε το email. Δοκίμασε ξανά.' };
  }
  return { ok: true as const };
}

/** Single use: the token row is deleted by the statement that checks it. Only parent accounts link. */
export async function redeemParentLink(db: Db, parentId: string, token: string) {
  const [p] = await db.select().from(user).where(eq(user.id, parentId));
  if (!p || p.role !== 'parent') return false; // checked first so a student does not burn the token
  const [row] = await db
    .delete(parentLinkToken)
    .where(
      and(eq(parentLinkToken.tokenHash, hash(token)), gt(parentLinkToken.expiresAt, new Date())),
    )
    .returning();
  if (!row) return false;
  await db.insert(parentLink).values({ parentId, studentId: row.studentId }).onConflictDoNothing();
  return true;
}

export async function childrenOf(db: Db, parentId: string): Promise<string[]> {
  const rows = await db
    .select({ id: parentLink.studentId })
    .from(parentLink)
    .where(eq(parentLink.parentId, parentId));
  return rows.map((r) => r.id);
}

export async function isParentOf(db: Db, parentId: string, studentId: string): Promise<boolean> {
  const rows = await db
    .select({ id: parentLink.studentId })
    .from(parentLink)
    .where(and(eq(parentLink.parentId, parentId), eq(parentLink.studentId, studentId)));
  return rows.length > 0;
}

/** Parents with at least one linked child, for the weekly digest. */
export async function parentsWithChildren(db: Db) {
  const rows = await db
    .select({ parentId: parentLink.parentId, email: user.email, childId: parentLink.studentId })
    .from(parentLink)
    .innerJoin(user, eq(user.id, parentLink.parentId));
  const m = new Map<string, { parentId: string; email: string; childIds: string[] }>();
  for (const r of rows) {
    const e = m.get(r.parentId) ?? { parentId: r.parentId, email: r.email, childIds: [] };
    e.childIds.push(r.childId);
    m.set(r.parentId, e);
  }
  return [...m.values()];
}
