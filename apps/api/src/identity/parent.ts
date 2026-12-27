import { Logger } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { and, asc, eq, gt, inArray } from 'drizzle-orm';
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
  const token = randomBytes(32).toString('base64url');
  // The student's row lock serialises concurrent requests, so the cooldown check and the insert are one atomic step.
  const allowed = await db.transaction(async (tx) => {
    await tx.select({ id: user.id }).from(user).where(eq(user.id, studentId)).for('update');
    // creation time = expiresAt - TTL, so no extra column
    const recent = await tx
      .select()
      .from(parentLinkToken)
      .where(
        and(
          eq(parentLinkToken.studentId, studentId),
          gt(parentLinkToken.expiresAt, new Date(Date.now() + TTL_MS - COOLDOWN_MS)),
        ),
      );
    if (recent.length) return false;
    await tx.delete(parentLinkToken).where(eq(parentLinkToken.studentId, studentId));
    await tx
      .insert(parentLinkToken)
      .values({ tokenHash: hash(token), studentId, expiresAt: new Date(Date.now() + TTL_MS) });
    return true;
  });
  if (!allowed)
    return { ok: false as const, error: 'Περίμενε λίγα λεπτά πριν ζητήσεις νέο σύνδεσμο.' };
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

export async function parentsOf(db: Db, studentId: string): Promise<string[]> {
  const rows = await db
    .select({ id: parentLink.parentId })
    .from(parentLink)
    .where(eq(parentLink.studentId, studentId));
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

export async function childrenWithNames(db: Db, parentId: string) {
  const ids = await childrenOf(db, parentId);
  if (!ids.length) return [];
  return db
    .select({ id: user.id, name: user.name })
    .from(user)
    .where(inArray(user.id, ids))
    .orderBy(asc(user.name));
}

// shortcut: cooldown is per process memory, so it resets on restart and is per instance; move to Redis/DB when scaling out.
const invited = new Map<string, number>();

/** The name goes into an email to a stranger: strip links and cap length. */
const safeName = (n: string) =>
  n
    .replace(/(https?:\/\/|www\.)\S*/gi, '')
    .trim()
    .slice(0, 60);

/** Always resolves the same way (no account enumeration). Emails only a student aged 15+; the link still needs the student's own request. */
export async function inviteStudent(
  db: Db,
  sendEmail: SendEmail,
  parentId: string,
  rawEmail: unknown,
) {
  const parsed = z.email().safeParse(rawEmail);
  if (!parsed.success) return { ok: false as const };
  const [p] = await db.select().from(user).where(eq(user.id, parentId));
  if (!p || p.role !== 'parent') return { ok: false as const };
  const last = invited.get(parentId);
  if (last && Date.now() - last < COOLDOWN_MS) return { ok: true as const };
  invited.set(parentId, Date.now());
  const [s] = await db.select().from(user).where(eq(user.email, parsed.data.trim().toLowerCase()));
  if (s && s.role === 'student' && s.birthDate && ageOn(s.birthDate) >= CONSENT_AGE) {
    // Not awaited so response time doesn't reveal whether the account exists; errors are logged without the address.
    void sendEmail(
      s.email,
      'Αίτημα σύνδεσης γονέα',
      `${safeName(p.name)} (${p.email}) ζητά να συνδεθεί με τον λογαριασμό σου για να βλέπει την πρόοδό σου.\n` +
        `Για να το εγκρίνεις: ${WEB_URL()}/syndesi-gonea?email=${encodeURIComponent(p.email)}`,
    ).catch((e) =>
      new Logger('Parent').error(`invite email failed: ${e instanceof Error ? e.name : 'error'}`),
    );
  }
  return { ok: true as const };
}
