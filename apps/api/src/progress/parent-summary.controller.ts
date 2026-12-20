import {
  Controller,
  ForbiddenException,
  Get,
  Headers as HeadersParam,
  Inject,
  OnModuleInit,
  Param,
  UnauthorizedException,
} from '@nestjs/common';
import { DB } from '../db.module';
import type { Db } from '../db';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { defaultEmail } from '../identity/email';
import { isParentOf } from '../identity/parent';
import { startDigestTimer, weeklySummary } from './parent-summary';

@Controller('parent')
export class ParentSummaryController implements OnModuleInit {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV !== 'test' && !process.env.VITEST)
      startDigestTimer(this.db, defaultEmail);
  }

  @Get('children/:id/summary')
  async summary(@Param('id') id: string, @HeadersParam() headers: Record<string, string>) {
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    if (!session) throw new UnauthorizedException();
    if (!(await isParentOf(this.db, session.user.id, id))) throw new ForbiddenException();
    return weeklySummary(this.db, id);
  }
}
