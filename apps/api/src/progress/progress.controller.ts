import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers as HeadersParam,
  Inject,
  NotFoundException,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { z } from 'zod';
import { DB } from '../db.module';
import type { Db } from '../db';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { dashboard, dashboardQuery } from './dashboard';
import { claimInput, claimInvite, myInvite } from './invite';
import { weeklyLeaderboard } from './leaderboard';
import { planQuery, studyPlan } from './plan';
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

  private async student(headers: Record<string, string>) {
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    if (!session) throw new UnauthorizedException();
    if (session.user.role !== 'student') throw new ForbiddenException();
    return session.user;
  }

  @Get('invite')
  async invite(@HeadersParam() headers: Record<string, string>) {
    return myInvite(this.db, (await this.student(headers)).id);
  }

  @Post('invite')
  async claim(@Body() raw: unknown, @HeadersParam() headers: Record<string, string>) {
    const user = await this.student(headers);
    const p = claimInput.safeParse(raw);
    if (!p.success) throw new BadRequestException('code');
    return { ok: await claimInvite(this.db, user, p.data.code) };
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

  @Get('plan')
  async plan(@Query() raw: unknown, @HeadersParam() headers: Record<string, string>) {
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    if (!session) throw new UnauthorizedException();
    const p = planQuery.safeParse(raw);
    if (!p.success)
      throw new BadRequestException({
        message: 'Validation failed',
        errors: z.flattenError(p.error),
      });
    const r = await studyPlan(this.db, session.user.id, p.data.subject, p.data.until);
    if (!r) throw new NotFoundException();
    if (r === 'date') throw new BadRequestException('date');
    return r;
  }

  @Get('leaderboard')
  async leaderboard(@HeadersParam() headers: Record<string, string>) {
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    if (!session) throw new UnauthorizedException();
    return weeklyLeaderboard(this.db, session.user.id);
  }
}
