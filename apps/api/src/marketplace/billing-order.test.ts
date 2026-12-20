import { describe, expect, it } from 'vitest';
import { createDb } from '../db';
import { handleWebhook } from './billing';
import { entitlement, stripeSubscription } from './schema';

const ev = (id: string, type: string, object: unknown) =>
  JSON.stringify({ id, type, data: { object } });

describe('deletion before checkout', () => {
  it('a late checkout.session.completed for a deleted subscription grants nothing', async () => {
    const db = await createDb({ url: '', pgliteDir: 'memory://' });
    await handleWebhook(db, ev('del_first', 'customer.subscription.deleted', { id: 'sub_z' }));
    expect(
      await handleWebhook(
        db,
        ev('co_late', 'checkout.session.completed', {
          client_reference_id: 'late-kid',
          subscription: 'sub_z',
        }),
      ),
    ).toEqual({ handled: false });
    expect(await db.select().from(entitlement)).toHaveLength(0);
    expect(await db.select().from(stripeSubscription)).toHaveLength(0);
  });
});
