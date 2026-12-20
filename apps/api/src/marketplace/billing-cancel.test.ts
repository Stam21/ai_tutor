import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import { createDb, type Db } from '../db';
import { parentLink, user } from '../identity/schema';
import { BillingController } from './billing.controller';
import { handleWebhook } from './billing';

const ev = (id: string, type: string, object: unknown) =>
  JSON.stringify({ id, type, data: { object } });
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- typed args for mock.calls
const stub = (status = 200) => vi.fn(async (..._a: unknown[]) => new Response('{}', { status }));
const ctl = (db: Db, uid?: string) =>
  new BillingController(db, {
    api: { getSession: async () => (uid ? { user: { id: uid } } : null) },
  } as never);
const ctlWith = (db: Db, uid: string | undefined, f: ReturnType<typeof stub>) => {
  vi.stubGlobal('fetch', f); // the controller uses the global fetch (default arg)
  return ctl(db, uid);
};

describe('billing plan and cancel', () => {
  let db: Db;
  const year = 365.25 * 864e5;
  const future = Math.floor(Date.now() / 1000) + 40 * 86400;
  const H = {};
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test');
    const mk = (id: string, role: string, age?: number) =>
      db.insert(user).values({
        id,
        name: id,
        email: `${id}@example.com`,
        role,
        birthDate: age ? new Date(Date.now() - age * year) : undefined,
      });
    await mk('kid', 'student', 16);
    await mk('adult', 'student', 20);
    await mk('free', 'student', 20);
    await mk('mama', 'parent');
    await mk('other', 'parent');
    await db.insert(parentLink).values({ parentId: 'mama', studentId: 'kid' });
    for (const [u, s] of [
      ['adult', 'sub_a'],
      ['kid', 'sub_k'],
    ]) {
      await handleWebhook(
        db,
        ev(`co_${s}`, 'checkout.session.completed', { client_reference_id: u, subscription: s }),
      );
      await handleWebhook(
        db,
        ev(`inv_${s}`, 'invoice.paid', {
          subscription: s,
          lines: { data: [{ period: { end: future } }] },
        }),
      );
    }
  });

  it('plan: free, premium, anonymous 401', async () => {
    expect(await ctl(db, 'free').plan(undefined, H)).toEqual({
      plan: 'free',
      validUntil: null,
      cancelAtPeriodEnd: false,
    });
    expect(await ctl(db, 'adult').plan(undefined, H)).toEqual({
      plan: 'premium',
      validUntil: new Date(future * 1000).toISOString(),
      cancelAtPeriodEnd: false,
    });
    await expect(ctl(db).plan(undefined, H)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('under-18 self 403, no subscription 404, unlinked 403: stub never called', async () => {
    const f = stub();
    await expect(ctlWith(db, 'kid', f).cancel({}, H)).rejects.toMatchObject({ status: 403 });
    await expect(ctlWith(db, 'free', f).cancel({}, H)).rejects.toMatchObject({ status: 404 });
    await expect(ctlWith(db, 'other', f).cancel({ studentId: 'kid' }, H)).rejects.toMatchObject({
      status: 403,
    });
    await expect(ctl(db, 'other').plan('kid', H)).rejects.toMatchObject({ status: 403 });
    expect(f).not.toHaveBeenCalled();
  });

  it('Stripe 500 gives 502 and records nothing', async () => {
    await expect(ctlWith(db, 'adult', stub(500)).cancel({}, H)).rejects.toMatchObject({
      status: 502,
    });
    expect((await ctl(db, 'adult').plan(undefined, H)).cancelAtPeriodEnd).toBe(false);
  });

  it('adult cancels: one form request, validUntil unchanged; deletion webhook ends it', async () => {
    const f = stub();
    const out = await ctlWith(db, 'adult', f).cancel({}, H);
    expect(out).toMatchObject({
      plan: 'premium',
      cancelAtPeriodEnd: true,
      validUntil: new Date(future * 1000).toISOString(),
    });
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.stripe.com/v1/subscriptions/sub_a');
    expect(String(init.body)).toBe('cancel_at_period_end=true');
    expect(await ctl(db, 'adult').plan(undefined, H)).toMatchObject({
      plan: 'premium',
      cancelAtPeriodEnd: true,
    });
    await handleWebhook(
      db,
      ev('del_a', 'customer.subscription.deleted', {
        id: 'sub_a',
        current_period_end: Math.floor(Date.now() / 1000) - 10,
      }),
    );
    expect(await ctl(db, 'adult').plan(undefined, H)).toEqual({
      plan: 'free',
      validUntil: null,
      cancelAtPeriodEnd: false,
    });
  });

  it('resubscribe after deletion: cancel targets the new subscription', async () => {
    await handleWebhook(
      db,
      ev('co_sub_b', 'checkout.session.completed', {
        client_reference_id: 'adult',
        subscription: 'sub_b',
      }),
    );
    await handleWebhook(
      db,
      ev('inv_sub_b', 'invoice.paid', {
        subscription: 'sub_b',
        lines: { data: [{ period: { end: future } }] },
      }),
    );
    await handleWebhook(db, ev('del_a', 'customer.subscription.deleted', { id: 'sub_a' })); // replay: acknowledged
    await expect(
      handleWebhook(
        db,
        ev('inv_late_a', 'invoice.paid', {
          subscription: 'sub_a',
          lines: { data: [{ period: { end: future } }] },
        }),
      ),
    ).rejects.toMatchObject({ status: 409 });
    const f = stub();
    expect(await ctlWith(db, 'adult', f).cancel({}, H)).toMatchObject({
      plan: 'premium',
      cancelAtPeriodEnd: true,
    });
    expect((f.mock.calls[0] as [string])[0]).toBe('https://api.stripe.com/v1/subscriptions/sub_b');
  });

  it('linked parent reads and cancels for a 16-year-old', async () => {
    expect(await ctl(db, 'mama').plan('kid', H)).toMatchObject({ plan: 'premium' });
    const f = stub();
    expect(await ctlWith(db, 'mama', f).cancel({ studentId: 'kid' }, H)).toMatchObject({
      cancelAtPeriodEnd: true,
    });
    expect(f).toHaveBeenCalledTimes(1);
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
});
