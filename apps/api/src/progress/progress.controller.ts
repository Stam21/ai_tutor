import {
  BadRequestException,
  Controller,
  Get,
  Headers as HeadersParam,
  Inject,
  NotFoundException,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { z } from 'zod';
import { DB } from '../db.module';
import type { Db } from '../db';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { dashboard, dashboardQuery } from './dashboard';
import { weeklyLeaderboard } from './leaderboard';
import { progressSummary } from './xp-worker';

@Controller('progress')
export class ProgressController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  @Get('me')
  async me(@HeadersParam() headers: Record<string, string>) {
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    if (!session) throw new UnauthorizedException();
    return progressSummary(this.db, session.user.id);
  }

  @Get('dashboard')
  async dashboard(@Query() raw: unknown, @HeadersParam() headers: Record<string, string>) {
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    if (!session) throw new UnauthorizedException();
    const p = dashboardQuery.safeParse(raw);
    if (!p.success)
      throw new BadRequestException({
        message: 'Validation failed',
        errors: z.flattenError(p.error),
      });
    const r = await dashboard(this.db, session.user.id, p.data.subject);
    if (!r) throw new NotFoundException();
    return r;
  }

  @Get('leaderboard')
  async leaderboard(@HeadersParam() headers: Record<string, string>) {
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    if (!session) throw new UnauthorizedException();
    return weeklyLeaderboard(this.db, session.user.id);
  }
}
