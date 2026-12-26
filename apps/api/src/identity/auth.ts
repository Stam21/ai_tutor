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

export function createAuth(
  db: Db,
  sendEmail: SendEmail = defaultEmail,
  secondaryStorage?: SecondaryStorage,
) {
  const webUrl = WEB_URL();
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
      },
    },
    emailAndPassword: { enabled: true, minPasswordLength: 8 },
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
        if (ctx.path === '/sign-in/email' && ctx.context.rateLimit.enabled) {
          // shortcut: needs Redis (production has it), add a memory counter if it ever runs without
          const email = String(ctx.body?.email ?? '')
            .trim()
            .toLowerCase();
          const n = await secondaryStorage?.increment?.(`sign-in:${email}`, 60);
          if (n && n > SIGN_INS_PER_EMAIL)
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
