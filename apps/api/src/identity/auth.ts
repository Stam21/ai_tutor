import { Logger } from '@nestjs/common';
import { betterAuth, type SecondaryStorage } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import type { Db } from '../db';
import { CLIENT_IP_HEADER } from './client-ip';
import { sendConsentRequest, WEB_URL } from './consent';
import { defaultEmail, type SendEmail } from './email';
import { parseAccountType, validateProfile } from './profile';
import * as schema from './schema';

const SIGN_INS_PER_EMAIL = 10; // a minute, from any address
const LINKS_PER_EMAIL = 5; // an hour, of each kind
const MAILS_LINK = ['/request-password-reset', '/send-verification-email'];

export function createAuth(
  db: Db,
  sendEmail: SendEmail = defaultEmail,
  secondaryStorage?: SecondaryStorage,
) {
  const webUrl = WEB_URL();
  // Not awaited: the answer must take as long, and be the same, when no account has this address. The sender logs failures.
  const mail = async (to: string, subject: string, text: string) =>
    void sendEmail(to, subject, text).catch(() => undefined);
  return betterAuth({
    baseURL: webUrl, // the web app proxies /api/* to us, so cookies live on the web origin
    secret: process.env.BETTER_AUTH_SECRET,
    trustedOrigins: [webUrl],
    // shortcut: Upstash free tier caps monthly commands (each session read is one), move to a paid plan when traffic nears the limit (no cookieCache: revoked sessions must 401 immediately)
    secondaryStorage,
    // DB keeps the session list for erasure (S04-T28); Redis is the fast read path.
    session: { storeSessionInDatabase: true },
    database: drizzleAdapter(db, { provider: 'pg', schema }),
    advanced: { ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] } },
    // On in production only (Better Auth default). Per address: a whole class signs in from one school address.
    rateLimit: {
      customRules: {
        '/sign-in/*': { window: 60, max: 40 },
        '/sign-up/*': { window: 60, max: 40 },
        '/request-password-reset': { window: 60, max: 20 },
        '/send-verification-email': { window: 60, max: 20 },
      },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, token }) =>
        mail(
          user.email,
          'Νέος κωδικός',
          `Ζήτησες νέο κωδικό για τον λογαριασμό σου. Διάλεξέ τον εδώ:\n${webUrl}/neos-kodikos?token=${token}\n\n` +
            'Ο σύνδεσμος λήγει σε μία ώρα. Αν δεν το ζήτησες εσύ, αγνόησε αυτό το μήνυμα: ο κωδικός σου μένει ίδιος.',
        ),
    },
    // An address that nobody has confirmed gets no notices and no digests (emailsOf). Signing in works without it.
    emailVerification: {
      sendOnSignUp: true,
      expiresIn: 7 * 24 * 60 * 60,
      sendVerificationEmail: ({ user, token }) =>
        mail(
          user.email,
          'Επιβεβαίωσε το email σου',
          `Πάτησε τον σύνδεσμο για να επιβεβαιώσεις ότι το email είναι δικό σου:\n` +
            `${webUrl}/api/auth/verify-email?token=${token}&callbackURL=%2Fepivevaiosi-email\n\n` +
            'Ο σύνδεσμος λήγει σε 7 ημέρες. Αν δεν έφτιαξες εσύ λογαριασμό, αγνόησε αυτό το μήνυμα.',
        ),
    },
    // Providers stay off unless their credentials are in the environment.
    socialProviders: {
      ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
        ? {
            google: {
              clientId: process.env.GOOGLE_CLIENT_ID,
              clientSecret: process.env.GOOGLE_CLIENT_SECRET,
            },
          }
        : {}),
      ...(process.env.APPLE_CLIENT_ID && process.env.APPLE_CLIENT_SECRET
        ? {
            apple: {
              clientId: process.env.APPLE_CLIENT_ID,
              clientSecret: process.env.APPLE_CLIENT_SECRET,
            },
          }
        : {}),
    },
    user: {
      additionalFields: {
        birthDate: { type: 'date', required: false },
        parentEmail: { type: 'string', required: false },
        schoolType: { type: 'string', required: false },
        schoolClass: { type: 'string', required: false },
        orientationGroup: { type: 'string', required: false },
        role: { type: 'string', input: false, defaultValue: 'student' },
        consentStatus: { type: 'string', input: false, defaultValue: 'not_required' },
      },
    },
    hooks: {
      // Consent inputs are sign-up only (input:false would also block sign-up); a student must not edit them later.
      before: createAuthMiddleware(async (ctx) => {
        const link = MAILS_LINK.includes(ctx.path);
        if ((ctx.path === '/sign-in/email' || link) && ctx.context.rateLimit.enabled) {
          // shortcut: needs Redis (production has it), add a memory counter if it ever runs without
          const email = String(ctx.body?.email ?? '')
            .trim()
            .toLowerCase();
          const n = await secondaryStorage?.increment?.(
            `${link ? ctx.path.slice(1) : 'sign-in'}:${email}`,
            link ? 3600 : 60,
          );
          if (n && n > (link ? LINKS_PER_EMAIL : SIGN_INS_PER_EMAIL))
            throw new APIError('TOO_MANY_REQUESTS', { message: 'Too many sign-in attempts' });
        }
        if (ctx.path !== '/update-user') return;
        if (
          ctx.body !== undefined &&
          (typeof ctx.body !== 'object' || ctx.body === null || Array.isArray(ctx.body))
        )
          throw new APIError('BAD_REQUEST', { message: 'Invalid body' });
        const body = (ctx.body ?? {}) as Record<string, unknown>;
        if ('birthDate' in body || 'parentEmail' in body) {
          throw new APIError('BAD_REQUEST', {
            message: 'birthDate and parentEmail cannot be changed',
          });
        }
      }),
    },
    databaseHooks: {
      // The address is only for the limits above: do not keep it, many users are minors.
      session: { create: { before: async (s) => ({ data: { ...s, ipAddress: null } }) } },
      user: {
        create: {
          before: async (u, ctx) => {
            // OAuth sign-ins arrive without a birth date; the profile is completed later.
            if (ctx?.path?.startsWith('/callback/')) {
              return { data: { ...u, consentStatus: 'needs_profile' } };
            }
            const acct = parseAccountType(ctx?.body);
            if (!acct.ok) throw new APIError('BAD_REQUEST', { message: acct.error });
            if (acct.parent) {
              return {
                data: {
                  ...u,
                  role: 'parent',
                  consentStatus: 'not_required',
                  birthDate: null,
                  parentEmail: null,
                  schoolType: null,
                  schoolClass: null,
                  orientationGroup: null,
                },
              };
            }
            const result = await validateProfile(db, u);
            if (!result.ok) throw new APIError('BAD_REQUEST', { message: result.error });
            return { data: { ...u, ...result.profile } };
          },
          after: async (u) => {
            if ((u as { role?: string }).role === 'parent') {
              new Logger('Auth').log(`parent sign-up user=${u.id} at=${new Date().toISOString()}`);
            }
            const { consentStatus, parentEmail } = u as {
              consentStatus?: string;
              parentEmail?: string | null;
            };
            if (consentStatus === 'pending' && parentEmail) {
              await sendConsentRequest(db, sendEmail, { ...u, parentEmail });
            }
          },
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
