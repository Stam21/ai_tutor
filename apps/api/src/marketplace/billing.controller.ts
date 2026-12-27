import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers as HeadersParam,
  HttpCode,
  HttpException,
  Inject,
  Post,
  Query,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { z } from 'zod';
import { DB } from '../db.module';
import type { Db } from '../db';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import {
  BillingError,
  cancelSubscription,
  createCheckout,
  getPlan,
  handleWebhook,
  stripeConfig,
  verifyStripeSignature,
} from './billing';

const body = z.object({ studentId: z.string().min(1).max(100).optional() });
export const fail = (e: unknown): never => {
  if (e instanceof BillingError)
    throw new HttpException({ statusCode: e.status, code: e.code }, e.status);
  throw e;
};

@Controller('billing')
export class BillingController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  @Post('checkout')
  @HttpCode(200)
  async checkout(@Body() raw: unknown, @HeadersParam() headers: Record<string, string>) {
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    if (!session) throw new UnauthorizedException();
    const parsed = body.safeParse(raw ?? {});
    if (!parsed.success) throw new BadRequestException();
    const origin = process.env.WEB_URL ?? 'http://localhost:3000';
    return createCheckout(
      this.db,
      session.user.id,
      parsed.data.studentId ?? session.user.id,
      origin,
    ).catch(fail);
  }

  @Get('plan')
  async plan(
    @Query('studentId') studentId: string | undefined,
    @HeadersParam() headers: Record<string, string>,
  ) {
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    if (!session) throw new UnauthorizedException();
    const parsed = body.safeParse({ studentId });
    if (!parsed.success) throw new BadRequestException();
    return getPlan(this.db, session.user.id, parsed.data.studentId ?? session.user.id).catch(fail);
  }

  @Post('cancel')
  @HttpCode(200)
  async cancel(@Body() raw: unknown, @HeadersParam() headers: Record<string, string>) {
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    if (!session) throw new UnauthorizedException();
    const parsed = body.safeParse(raw ?? {});
    if (!parsed.success) throw new BadRequestException();
    return cancelSubscription(
      this.db,
      session.user.id,
      parsed.data.studentId ?? session.user.id,
    ).catch(fail);
  }

  // rawBody is captured for this route only (main.ts): the signature covers the exact bytes
  @Post('webhook')
  @HttpCode(200)
  async webhook(
    @Req() req: { rawBody?: Buffer },
    @HeadersParam('stripe-signature') sig: string | undefined,
  ) {
    const raw = req.rawBody?.toString('utf8');
    if (!raw || !verifyStripeSignature(raw, sig, stripeConfig().secret))
      throw new BadRequestException('Invalid signature');
    await handleWebhook(this.db, raw).catch(fail);
    return { received: true };
  }
}
