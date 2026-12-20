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
import { DB } from '../db.module';
import type { Db } from '../db';
import type { Auth } from './auth';
import { defaultEmail } from './email';
import { AUTH } from './auth.token';
import { completeProfile } from './profile';

@Controller('profile')
export class ProfileController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  @Post('complete')
  @HttpCode(200)
  async complete(@Body() raw: unknown, @HeadersParam() headers: Record<string, string>) {
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    if (!session) throw new UnauthorizedException();
    const res = await completeProfile(this.db, defaultEmail, session.user.id, raw);
    if (!res.ok) throw new BadRequestException(res.error);
    return { consentStatus: res.consentStatus };
  }
}
