import { createHmac } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { createDb, type Db } from '../db';
import { parentLink, user } from '../identity/schema';
import { BillingController } from './billing.controller';
import { BillingError, createCheckout, handleWebhook, verifyStripeSignature } from './billing';
import { entitlement, stripeEvent } from './schema';

const SECRET = 'whsec_test';
const sign = (raw: string, t = Math.floor(Date.now() / 1000), secret = SECRET) =>
  `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`;
const ev = (id: string, type: string, object: unknown) =>
  JSON.stringify({ id, type, data: { object } });
const stub = (status = 200, body: unknown = { url: 'https://checkout.stripe.com/c/x' }) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('billing', () => {
  let db: Db;
  const year = 365.25 * 864e5;
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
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
    await mk('mama', 'parent');
    await mk('other', 'parent');
    await db.insert(parentLink).values({ parentId: 'mama', studentId: 'kid' });
  });
  afterEach(() => vi.unstubAllEnvs());
  const configured = () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test');
    vi.stubEnv('STRIPE_PRICE_ID', 'price_1');
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', SECRET);
  };

  it('checkout: minor gets 403, linked parent gets a URL, unlinked parent 403, unset env 503', async () => {
    await expect(createCheckout(db, 'kid', 'kid', 'http://w', stub())).rejects.toMatchObject({
      status: 503,
      code: 'BILLING_NOT_CONFIGURED',
    });
    configured();
    await expect(createCheckout(db, 'kid', 'kid', 'http://w', stub())).rejects.toMatchObject({
      status: 403,
    });
    await expect(createCheckout(db, 'other', 'kid', 'http://w', stub())).rejects.toMatchObject({
      status: 403,
    });
    const f = stub();
    expect(await createCheckout(db, 'mama', 'kid', 'http://w', f)).toEqual({
      url: 'https://checkout.stripe.com/c/x',
    });
    const [, init] = (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0];
    expect(String(init.body)).toContain('client_reference_id=kid');
    expect(String(init.body)).toContain('mode=subscription');
    expect((await createCheckout(db, 'adult', 'adult', 'http://w', stub())).url).toBeTruthy();
    await expect(
      createCheckout(db, 'mama', 'kid', 'http://w', stub(500, {})),
    ).rejects.toBeInstanceOf(BillingError);
  });

  it('signature: valid, tampered, wrong secret, stale, unset secret', () => {
    const raw = '{"a":1}';
    expect(verifyStripeSignature(raw, sign(raw), SECRET)).toBe(true);
    expect(verifyStripeSignature(raw + ' ', sign(raw), SECRET)).toBe(false);
    expect(verifyStripeSignature(raw, sign(raw, undefined, 'other'), SECRET)).toBe(false);
    expect(
      verifyStripeSignature(raw, sign(raw, Math.floor(Date.now() / 1000) - 3600), SECRET),
    ).toBe(false);
    expect(verifyStripeSignature(raw, sign(raw), undefined)).toBe(false);
  });

  it('webhook controller: bad signature is 400 and changes nothing', async () => {
    configured();
    const c = new BillingController(db, {} as never);
    const raw = ev('evt_bad', 'checkout.session.completed', {
      client_reference_id: 'adult',
      subscription: 'sub_bad',
    });
    await expect(
      c.webhook({ rawBody: Buffer.from(raw) }, sign(raw, undefined, 'wrong')),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(c.webhook({ rawBody: Buffer.from(raw) }, undefined)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', '');
    await expect(
      c.webhook({ rawBody: Buffer.from(raw) }, sign(raw, undefined, '')),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(await db.select().from(entitlement).where(eq(entitlement.userId, 'adult'))).toHaveLength(
      0,
    );
    expect(await db.select().from(stripeEvent).where(eq(stripeEvent.id, 'evt_bad'))).toHaveLength(
      0,
    );
    configured();
    const ok = ev('evt_ok_ctrl', 'ping', {});
    expect(await c.webhook({ rawBody: Buffer.from(ok) }, sign(ok))).toEqual({ received: true });
  });

  it('purchase, renewal, cancellation; replay changes nothing', async () => {
    const now = new Date('2026-01-01T00:00:00Z');
    const until = async () =>
      (await db.select().from(entitlement).where(eq(entitlement.userId, 'kid'))).map((r) =>
        r.validUntil.getTime(),
      );
    await handleWebhook(
      db,
      ev('evt_1', 'checkout.session.completed', {
        client_reference_id: 'kid',
        subscription: 'sub_1',
      }),
      now,
    );
    expect(await until()).toEqual([now.getTime() + 31 * 864e5]);
    const renew = ev('evt_2', 'invoice.paid', {
      subscription: 'sub_1',
      lines: { data: [{ period: { end: 1_800_000_000 } }] },
    });
    await handleWebhook(db, renew, now);
    expect(await until()).toEqual([1_800_000_000_000]);
    expect(await handleWebhook(db, renew, now)).toEqual({ handled: false });
    await handleWebhook(
      db,
      ev('evt_2', 'invoice.paid', {
        subscription: 'sub_1',
        lines: { data: [{ period: { end: 1_900_000_000 } }] },
      }),
      now,
    );
    expect(await until()).toEqual([1_800_000_000_000]); // same id, different body: still ignored
    await handleWebhook(
      db,
      ev('evt_2b', 'invoice.paid', {
        subscription: 'sub_1',
        lines: { data: [{ period: { end: 1_700_000_000 } }] },
      }),
      now,
    );
    expect(await until()).toEqual([1_800_000_000_000]); // an older period never shortens
    await handleWebhook(
      db,
      ev('evt_3', 'customer.subscription.deleted', {
        id: 'sub_1',
        current_period_end: 1_700_000_000,
      }),
      now,
    );
    expect(await until()).toEqual([1_700_000_000_000]);
  });

  it('deletion: unknown subscription is acknowledged; basil item period end is used', async () => {
    const before = await db.select().from(entitlement);
    expect(
      await handleWebhook(
        db,
        ev('evt_del_unk', 'customer.subscription.deleted', { id: 'sub_none' }),
      ),
    ).toEqual({ handled: false });
    expect(
      await db.select().from(stripeEvent).where(eq(stripeEvent.id, 'evt_del_unk')),
    ).toHaveLength(1);
    expect(await db.select().from(entitlement)).toEqual(before);
    await handleWebhook(
      db,
      ev('evt_co_b', 'checkout.session.completed', {
        client_reference_id: 'basilkid',
        subscription: 'sub_b',
      }),
    );
    const items = {
      data: [{ current_period_end: 1_700_000_000 }, { current_period_end: 1_710_000_000 }],
    };
    await handleWebhook(
      db,
      ev('evt_del_b', 'customer.subscription.deleted', { id: 'sub_b', items }),
    );
    const r = await db.select().from(entitlement).where(eq(entitlement.userId, 'basilkid'));
    expect(r.map((x) => x.validUntil.getTime())).toEqual([1_710_000_000_000]);
  });

  it('invoice.paid before checkout: 409, nothing stored; replay after checkout sets the exact end', async () => {
    const now = new Date('2026-01-01T00:00:00Z');
    const inv = ev('evt_early', 'invoice.paid', {
      subscription: 'sub_late',
      lines: { data: [{ period: { end: 1_850_000_000 } }] },
    });
    await expect(handleWebhook(db, inv, now)).rejects.toMatchObject({
      status: 409,
      code: 'UNKNOWN_SUBSCRIPTION',
    });
    expect(await db.select().from(stripeEvent).where(eq(stripeEvent.id, 'evt_early'))).toHaveLength(
      0,
    );
    await handleWebhook(
      db,
      ev('evt_co', 'checkout.session.completed', {
        client_reference_id: 'adult',
        subscription: 'sub_late',
      }),
      now,
    );
    await handleWebhook(db, inv, now);
    const r = await db.select().from(entitlement).where(eq(entitlement.userId, 'adult'));
    expect(r.map((x) => x.validUntil.getTime())).toEqual([1_850_000_000_000]);
  });

  it('invoice.paid: legacy and basil (2025-03-31+) shapes both normalise', async () => {
    const lines = { data: [{ period: { end: 1_900_000_000 } }] };
    await handleWebhook(db, ev('evt_leg', 'invoice.paid', { subscription: 'sub_late', lines }));
    const until = async () =>
      (
        await db.select().from(entitlement).where(eq(entitlement.userId, 'adult'))
      )[0].validUntil.getTime();
    expect(await until()).toBe(1_900_000_000_000);
    const basil = {
      parent: { subscription_details: { subscription: 'sub_late' } },
      lines: { data: [{ period: { end: 1_950_000_000 } }] },
    };
    await handleWebhook(db, ev('evt_basil', 'invoice.paid', basil));
    expect(await until()).toBe(1_950_000_000_000);
    await expect(
      handleWebhook(db, ev('evt_nosub', 'invoice.paid', { lines })),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('malformed handled event is 400; unknown type is acknowledged', async () => {
    await expect(
      handleWebhook(db, ev('evt_x', 'invoice.paid', { subscription: 's' })),
    ).rejects.toMatchObject({ status: 400 });
    await expect(handleWebhook(db, 'nope')).rejects.toMatchObject({ status: 400 });
    expect(await handleWebhook(db, ev('evt_y', 'charge.refunded', {}))).toEqual({ handled: false });
  });
});
