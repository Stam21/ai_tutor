import {
  BadRequestException,
  Body,
  Controller,
  Headers as HeadersParam,
  HttpCode,
  Inject,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { z } from 'zod';
import { DB } from '../db.module';
import type { Db } from '../db';
import type { Auth } from './auth';
import { AUTH } from './auth.token';
import { confirmConsent, resendConsent } from './consent';
import { defaultEmail } from './email';

const body = z.object({ token: z.string().min(20).max(100) });

@Controller('consent')
export class ConsentController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  @Post('resend')
  @HttpCode(200)
  async resend(@HeadersParam() headers: Record<string, string>) {
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    if (!session) throw new UnauthorizedException();
    const res = await resendConsent(this.db, defaultEmail, session.user.id);
    if (!res.ok) throw new BadRequestException(res.error);
    return { ok: true };
  }

  // POST, not GET: email link scanners prefetch GET links and would confirm on the parent's behalf.
  @Post('confirm')
  @HttpCode(200)
  async confirm(@Body() raw: unknown) {
    const parsed = body.safeParse(raw);
    if (!parsed.success || !(await confirmConsent(this.db, parsed.data.token))) {
      throw new BadRequestException('Ο σύνδεσμος δεν είναι έγκυρος ή έχει λήξει.');
    }
    return { ok: true };
  }
}
