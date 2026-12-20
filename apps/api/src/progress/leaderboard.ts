import { createHmac } from 'node:crypto';
import { and, gt, gte, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db';
import { schoolClassOf, usersInClass } from '../identity/directory';
import { xpLedger } from './schema';

const TZ = 'Europe/Athens';
const TOP = 50;

function athensWall(t: Date) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: TZ,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    })
      .formatToParts(t)
      .map((x) => [x.type, +x.value]),
  );
  return { p, wall: Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) };
}

/** Instant of Monday 00:00 Athens time of the week containing `now`. */
export function weekStartAthens(now: Date): Date {
  const { p } = athensWall(now);
  const dow = (new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay() + 6) % 7; // Mon=0
  const wallMidnight = Date.UTC(p.year, p.month - 1, p.day - dow);
  let guess = wallMidnight - (athensWall(new Date(wallMidnight)).wall - wallMidnight);
  guess = wallMidnight - (athensWall(new Date(guess)).wall - guess); // re-check across a DST change
  return new Date(guess);
}

function secret() {
  const s = process.env.LEADERBOARD_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === 'production')
    throw new Error('LEADERBOARD_SECRET is required in production');
  return 'dev-leaderboard-secret';
}

/** Keyed hash, so labels can't be reversed by hashing known user ids. */
export function pseudonym(userId: string): string {
  return `Μαθητής #${createHmac('sha256', secret()).update(userId).digest('hex').slice(0, 8)}`;
}

export type LeaderboardEntry = { rank: number | null; label: string; xp: number; me: boolean };

// shortcut: Postgres query, move to Redis sorted sets when Redis state exists
export async function weeklyLeaderboard(db: Db, userId: string, now = new Date()) {
  const mine = (await schoolClassOf(db, [userId])).get(userId);
  if (!mine)
    return {
      top: [] as LeaderboardEntry[],
      me: { rank: null, label: pseudonym(userId), xp: 0, me: true } as LeaderboardEntry,
    };
  const ranked = await db
    .select({ userId: xpLedger.userId, xp: sql<number>`sum(${xpLedger.xp})::int` })
    .from(xpLedger)
    .where(
      and(
        gte(xpLedger.createdAt, weekStartAthens(now)),
        inArray(xpLedger.userId, usersInClass(db, mine)),
      ),
    )
    .groupBy(xpLedger.userId)
    .having(gt(sql`sum(${xpLedger.xp})`, 0))
    .orderBy(sql`sum(${xpLedger.xp}) desc`, xpLedger.userId);
  // competition ranking: ties share a rank, the next rank skips (1, 2, 2, 4)
  const rank = (i: number) => ranked.findIndex((x) => x.xp === ranked[i].xp) + 1;
  const entry = (r: (typeof ranked)[number], i: number): LeaderboardEntry => ({
    rank: rank(i),
    label: pseudonym(r.userId),
    xp: r.xp,
    me: r.userId === userId,
  });
  const idx = ranked.findIndex((r) => r.userId === userId);
  return {
    top: ranked.slice(0, TOP).map(entry),
    me:
      idx >= 0
        ? entry(ranked[idx], idx)
        : { rank: null, label: pseudonym(userId), xp: 0, me: true },
  };
}
