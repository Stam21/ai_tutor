import { eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../db';
import { emit } from '../events/events';
import { outbox } from '../events/schema';
import { eraseUser } from './erase';
import { claimInvite, INVITE, myInvite } from './invite';
import { referral, xpLedger } from './schema';
import { runXpBatch } from './xp-worker';

describe('invite a friend', () => {
  let db: Db;
  const NOW = new Date('2026-12-10T10:00:00Z');
  const fresh = (id: string) => ({ id, createdAt: new Date('2026-12-09T10:00:00Z') });
  const practise = async (user_id: string, ...days: number[]) => {
    for (const d of days) {
      const payload = { user_id, objective_ids: [1], duration_ms: 1000, correct: true };
      await emit(db, {
        ...{ type: 'exercise_attempted', version: 1, payload: { ...payload, client: 'web' } },
      } as never);
      await db
        .update(outbox)
        .set({ createdAt: new Date(`2026-12-${d}T10:00:00Z`) })
        .where(sql`id = (select max(id) from events.outbox)`);
    }
    await runXpBatch(db);
  };
  const bonus = async (userId: string) =>
    (await db.select().from(xpLedger).where(eq(xpLedger.userId, userId))).filter(
      (r) => r.xp === INVITE.xp,
    ).length;

  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
  }, 60_000);

  it('takes a code once, from a new account, and never one’s own', async () => {
    const { code } = await myInvite(db, 'anna');
    expect((await myInvite(db, 'anna')).code).toBe(code);
    const other = (await myInvite(db, 'eva')).code;
    expect(await claimInvite(db, fresh('anna'), code, NOW)).toBe(false);
    expect(await claimInvite(db, fresh('nikos'), 'ffffffffffff', NOW)).toBe(false);
    const old = { id: 'old', createdAt: new Date('2026-11-01T10:00:00Z') };
    expect(await claimInvite(db, old, code, NOW)).toBe(false);
    expect(await claimInvite(db, fresh('nikos'), code, NOW)).toBe(true);
    expect(await claimInvite(db, fresh('nikos'), other, NOW)).toBe(false);
    expect(await myInvite(db, 'anna')).toMatchObject({ friends: 1, rewarded: 0 });
  });

  it('rewards both on the third day of practice, once', async () => {
    await practise('nikos', 10, 10, 11);
    expect([await bonus('nikos'), await bonus('anna')]).toEqual([0, 0]);
    await practise('nikos', 12, 13);
    expect([await bonus('nikos'), await bonus('anna')]).toEqual([1, 1]);
    await db.execute(sql`delete from events.consumer_offset`); // a full replay
    await runXpBatch(db);
    expect([await bonus('nikos'), await bonus('anna')]).toEqual([1, 1]);
    expect((await myInvite(db, 'anna')).rewarded).toBe(1);
  });

  it('stops paying the inviter at the ceiling, and forgets erased accounts', async () => {
    await db.insert(referral).values(
      Array.from({ length: INVITE.max - 1 }, (_, i) => ({
        ...{ userId: `f${i}`, inviterId: 'anna', rewardedAt: NOW },
      })),
    );
    await claimInvite(db, fresh('late'), (await myInvite(db, 'anna')).code, NOW);
    await practise('late', 11, 12, 13);
    expect([await bonus('late'), await bonus('anna')]).toEqual([1, 1]);
    await eraseUser(db, 'anna');
    expect(await db.select().from(referral)).toHaveLength(0);
  });
});
