import { Controller, Inject, Post } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DB } from '../db.module';
import type { Db } from '../db';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { TEST_EMAIL } from '../identity/dev-user';
import { userBadge, xpLedger } from './schema';

export const SEED_NAMES = Array.from(
  { length: 54 },
  (_, i) => `Ονοματεπώνυμο Δοκιμής ${String(i + 1).padStart(2, '0')}`,
);

// Dev only (never registered in production): 54 classmates (class A) with weekly XP above the test user, who gets 5 XP (rank 55) and one badge.
// Idempotent; every call moves the ledger rows to "now" so they stay inside the current week.
@Controller('dev')
export class DevLeaderboardSeedController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  @Post('seed-leaderboard')
  async seed() {
    const ctx = await this.auth.$context;
    const ids: string[] = [];
    for (let i = 0; i < SEED_NAMES.length; i++) {
      const email = `lb-seed-${i + 1}@example.com`;
      const u =
        (await ctx.internalAdapter.findUserByEmail(email))?.user ??
        (await ctx.internalAdapter.createUser(
          {
            name: SEED_NAMES[i],
            email,
            emailVerified: true,
            birthDate: new Date('2008-01-01'),
            schoolType: 'GEL',
            schoolClass: 'A',
            consentStatus: 'not_required',
          } as never,
          undefined as never,
        ));
      ids.push(u.id);
    }
    const me = (await ctx.internalAdapter.findUserByEmail(TEST_EMAIL))!.user.id;
    const rows = [
      ...ids.map((userId, i) => ({ userId, eventId: `lb-seed:${i}`, xp: 100 + i })),
      { userId: me, eventId: 'lb-seed:me', xp: 5 },
    ];
    await this.db
      .insert(xpLedger)
      .values(rows)
      .onConflictDoUpdate({
        target: xpLedger.eventId,
        set: { createdAt: sql`now()`, xp: sql`excluded.xp` },
      });
    await this.db
      .insert(userBadge)
      .values({ userId: me, badge: 'first_exercise' })
      .onConflictDoNothing();
    return { names: SEED_NAMES };
  }
}

export const devLeaderboardSeed = (env = process.env.NODE_ENV) =>
  env === 'production' ? [] : [DevLeaderboardSeedController];
