import { randomUUID } from 'node:crypto';
import {
  Body,
  Controller,
  Headers as HeadersParam,
  Inject,
  NotFoundException,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { DB } from '../db.module';
import type { Db } from '../db';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { feeOf, forSale, markPaid } from './sales';
import { entitlement, purchase, stripeSubscription } from './schema';

// Dev only (never registered in production): makes the signed-in user premium for 20 days with a live (not cancelling) subscription.
// Idempotent: replaces the user's entitlement rows each call.
@Controller('dev')
export class DevSeedPremiumController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  @Post('seed-premium')
  async seed(@HeadersParam() headers: Record<string, string>) {
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    if (!session) throw new UnauthorizedException();
    const userId = session.user.id;
    const validUntil = new Date(Date.now() + 20 * 864e5);
    await this.db.delete(entitlement).where(eq(entitlement.userId, userId));
    await this.db.insert(entitlement).values({ userId, plan: 'premium', validUntil });
    const id = `sub_dev_${userId}`;
    await this.db
      .insert(stripeSubscription)
      .values({ id, userId })
      .onConflictDoUpdate({ target: stripeSubscription.id, set: { cancelAtPeriodEnd: false } });
    return { validUntil: validUntil.toISOString() };
  }

  /** Buys a product without Stripe. */
  @Post('seed-purchase')
  async purchase(@Body() raw: unknown, @HeadersParam() headers: Record<string, string>) {
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    if (!session) throw new UnauthorizedException();
    const { productId } = z.object({ productId: z.number().int() }).parse(raw);
    const p = await forSale(this.db, productId);
    if (!p) throw new NotFoundException();
    const { title, priceCents } = p.live;
    const id = randomUUID();
    const userId = session.user.id;
    await this.db.insert(purchase).values({
      ...{ id, productId, title, studentId: userId, buyerId: userId },
      ...{ amountCents: priceCents, feeCents: feeOf(priceCents) },
    });
    await markPaid(this.db, id, `pi_dev_${id}`, new Date());
    return { id };
  }
}

export const devMarketplaceControllers = (env = process.env.NODE_ENV) =>
  env === 'production' ? [] : [DevSeedPremiumController];
