import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { groupSlugsFor } from '../curriculum/curriculum';
import { sendConsentRequest } from './consent';
import type { SendEmail } from './email';
import { user } from './schema';

export const CONSENT_AGE = 15; // age of digital consent in Greece, Ν. 4624/2019 άρθρο 21

// UTC on both sides so the server's timezone never shifts a birthday.
export function ageOn(birthDate: Date, today = new Date()): number {
  let age = today.getUTCFullYear() - birthDate.getUTCFullYear();
  const m = today.getUTCMonth() - birthDate.getUTCMonth();
  if (m < 0 || (m === 0 && today.getUTCDate() < birthDate.getUTCDate())) age--;
  return age;
}

const input = z.object({
  email: z.string(),
  birthDate: z.coerce.date(),
  parentEmail: z.email().nullish(),
  schoolType: z.enum(['GEL', 'EPAL']),
  schoolClass: z.enum(['A', 'B', 'C']),
  orientationGroup: z.string().nullish(),
});

type Result =
  | {
      ok: true;
      profile: {
        birthDate: Date;
        parentEmail: string | null;
        schoolType: string;
        schoolClass: string;
        orientationGroup: string | null;
        consentStatus: 'pending' | 'not_required';
      };
    }
  | { ok: false; error: string };

/** Validates sign-up profile fields (trust boundary) and decides whether parental consent is needed. */
export async function validateProfile(db: Db, raw: unknown, today = new Date()): Promise<Result> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: 'Λείπουν ή είναι λάθος στοιχεία προφίλ.' };
  const p = parsed.data;

  const age = ageOn(p.birthDate, today);
  if (Number.isNaN(age) || age < 12) return { ok: false, error: 'Μη έγκυρη ημερομηνία γέννησης.' };

  const group = p.orientationGroup || null;
  const allowed = await groupSlugsFor(db, p.schoolType, p.schoolClass);
  if (group ? !allowed.includes(group) : allowed.length > 0) {
    return { ok: false, error: 'Μη έγκυρη ομάδα προσανατολισμού για την τάξη.' };
  }

  const needsConsent = age < CONSENT_AGE;
  const parentEmail = p.parentEmail?.trim().toLowerCase() || null;
  if (needsConsent && (!parentEmail || parentEmail === p.email.trim().toLowerCase())) {
    return {
      ok: false,
      error: 'Χρειάζεται το email ενός γονέα/κηδεμόνα (διαφορετικό από το δικό σου).',
    };
  }

  return {
    ok: true,
    profile: {
      birthDate: p.birthDate,
      parentEmail: needsConsent ? parentEmail : null,
      schoolType: p.schoolType,
      schoolClass: p.schoolClass,
      orientationGroup: group,
      consentStatus: needsConsent ? 'pending' : 'not_required',
    },
  };
}

const accountInput = z.object({
  accountType: z.enum(['student', 'parent']).default('student'),
  adultConfirmed: z.boolean().optional(),
});

/** 'parent' needs an explicit adult confirmation; anything else is the student path. */
export function parseAccountType(raw: unknown) {
  const p = accountInput.safeParse(raw ?? {});
  if (!p.success) return { ok: false as const, error: 'Μη έγκυρος τύπος λογαριασμού.' };
  if (p.data.accountType === 'parent' && p.data.adultConfirmed !== true)
    return { ok: false as const, error: 'Χρειάζεται επιβεβαίωση ότι είσαι ενήλικας.' };
  return { ok: true as const, parent: p.data.accountType === 'parent' };
}

/** Finishes an OAuth account: same validation and consent flow as sign-up. Only works from needs_profile. */
export async function completeProfile(db: Db, sendEmail: SendEmail, userId: string, raw: unknown) {
  const [u] = await db.select().from(user).where(eq(user.id, userId));
  if (!u || u.consentStatus !== 'needs_profile')
    return { ok: false as const, error: 'Το προφίλ έχει ήδη ολοκληρωθεί.' };
  const body = typeof raw === 'object' && raw ? raw : {};
  const acct = parseAccountType(body);
  if (!acct.ok) return acct;
  if (acct.parent) {
    const [saved] = await db
      .update(user)
      .set({ role: 'parent', consentStatus: 'not_required', updatedAt: new Date() })
      .where(and(eq(user.id, userId), eq(user.consentStatus, 'needs_profile')))
      .returning();
    if (!saved) return { ok: false as const, error: 'Το προφίλ έχει ήδη ολοκληρωθεί.' };
    return { ok: true as const, consentStatus: saved.consentStatus };
  }
  const result = await validateProfile(db, { ...body, email: u.email });
  if (!result.ok) return result;
  const [saved] = await db
    .update(user)
    .set({ ...result.profile, updatedAt: new Date() })
    .where(and(eq(user.id, userId), eq(user.consentStatus, 'needs_profile')))
    .returning();
  if (!saved) return { ok: false as const, error: 'Το προφίλ έχει ήδη ολοκληρωθεί.' };
  if (saved.consentStatus === 'pending' && saved.parentEmail) {
    await sendConsentRequest(db, sendEmail, {
      id: saved.id,
      name: saved.name,
      parentEmail: saved.parentEmail,
    });
  }
  return { ok: true as const, consentStatus: saved.consentStatus };
}
