import { beforeAll, describe, expect, it } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import { createDb, type Db } from '../db';
import { user } from '../identity/schema';
import { BillingController } from './billing.controller';
import { DevSeedPremiumController, devMarketplaceControllers } from './dev-seed-premium.controller';
import { entitlement, stripeSubscription } from './schema';

describe('dev seed-premium', () => {
  let db: Db;
  const auth = (uid?: string) =>
    ({ api: { getSession: async () => (uid ? { user: { id: uid } } : null) } }) as never;
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    await db.insert(user).values({
      id: 'u1',
      name: 'u1',
      email: 'u1@example.com',
      role: 'student',
      birthDate: new Date('2000-01-01'),
    });
  });

  it('401 when anonymous', async () => {
    await expect(new DevSeedPremiumController(db, auth()).seed({})).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('makes the user premium, idempotently', async () => {
    const c = new DevSeedPremiumController(db, auth('u1'));
    await c.seed({});
    const { validUntil } = await c.seed({});
    expect(await db.select().from(entitlement)).toHaveLength(1);
    expect(await db.select().from(stripeSubscription)).toMatchObject([
      { id: 'sub_dev_u1', cancelAtPeriodEnd: false },
    ]);
    expect(await new BillingController(db, auth('u1')).plan(undefined, {})).toEqual({
      plan: 'premium',
      validUntil,
      cancelAtPeriodEnd: false,
    });
  });

  it('is absent in production', () => {
    expect(devMarketplaceControllers('production')).toEqual([]);
    expect(devMarketplaceControllers('development')).toHaveLength(1);
  });
});
