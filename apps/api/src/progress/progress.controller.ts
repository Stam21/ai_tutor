import { Controller, Get, Headers as HeadersParam, Inject, UnauthorizedException } from '@nestjs/common';
import { DB } from '../db.module';
import type { Db } from '../db';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { weeklyLeaderboard } from './leaderboard';

@Controller('progress')
export class ProgressController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  @Get('leaderboard')
  async leaderboard(@HeadersParam() headers: Record<string, string>) {
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    if (!session) throw new UnauthorizedException();
    return weeklyLeaderboard(this.db, session.user.id);
  }
}
