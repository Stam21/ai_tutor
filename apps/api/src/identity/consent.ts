import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import type { Db } from '../db';
import type { SendEmail } from './email';
import { consentToken, user } from './schema';

const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const COOLDOWN_MS = 10 * 60 * 1000;
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

export async function createConsentToken(db: Db, userId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db
    .insert(consentToken)
    .values({ tokenHash: hash(token), userId, expiresAt: new Date(Date.now() + TTL_MS) });
  return token;
}

/** Single use: the token row is deleted in the same statement that checks it. */
export async function confirmConsent(db: Db, token: string): Promise<boolean> {
  const [row] = await db
    .delete(consentToken)
    .where(and(eq(consentToken.tokenHash, hash(token)), gt(consentToken.expiresAt, new Date())))
    .returning();
  if (!row) return false;
  await db
    .update(user)
    .set({ consentStatus: 'granted', updatedAt: new Date() })
    .where(eq(user.id, row.userId));
  return true;
}

export const WEB_URL = () => process.env.WEB_URL ?? 'http://localhost:3000';

export async function sendConsentRequest(
  db: Db,
  sendEmail: SendEmail,
  u: { id: string; name: string; parentEmail: string },
) {
  const token = await createConsentToken(db, u.id);
  try {
    await sendEmail(
      u.parentEmail,
      'Συγκατάθεση γονέα για λογαριασμό μαθητή',
      `Το παιδί σας (${u.name}) δημιούργησε λογαριασμό. Επειδή είναι κάτω των 15, χρειάζεται η συγκατάθεσή σας:\n` +
        `${WEB_URL()}/goneis/epivevaiosi?token=${token}\n\nΟ σύνδεσμος λήγει σε 7 ημέρες.`,
    );
    return true;
  } catch {
    // the sender already logged (no address/body); drop the token so a failed send does not start the cooldown
    await db.delete(consentToken).where(eq(consentToken.userId, u.id));
    return false;
  }
}

/** Pending under-15 students only; one resend per cooldown (creation time = expiresAt - TTL). */
export async function resendConsent(db: Db, sendEmail: SendEmail, userId: string) {
  const [s] = await db.select().from(user).where(eq(user.id, userId));
  if (!s || s.role !== 'student' || s.consentStatus !== 'pending' || !s.parentEmail)
    return { ok: false as const, error: 'Δεν απαιτείται συγκατάθεση.' };
  const recent = await db
    .select()
    .from(consentToken)
    .where(
      and(
        eq(consentToken.userId, userId),
        gt(consentToken.expiresAt, new Date(Date.now() + TTL_MS - COOLDOWN_MS)),
      ),
    );
  if (recent.length)
    return { ok: false as const, error: 'Περίμενε λίγα λεπτά πριν ζητήσεις νέο email.' };
  await db.delete(consentToken).where(eq(consentToken.userId, userId));
  const sent = await sendConsentRequest(db, sendEmail, {
    id: s.id,
    name: s.name,
    parentEmail: s.parentEmail,
  });
  return sent
    ? { ok: true as const }
    : { ok: false as const, error: 'Δεν στάλθηκε το email. Δοκίμασε ξανά.' };
}
