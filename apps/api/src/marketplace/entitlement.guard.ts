import { CanActivate, Logger, ExecutionContext, HttpException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { DB } from '../db.module';
import type { Db } from '../db';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { athensDay, consume, refund } from './entitlements';

export const clock = { now: () => new Date() }; // replaceable in tests

/** Free-tier daily limits for POST /practice/check and /practice/reveal (level full). */
@Injectable()
export class EntitlementGuard implements CanActivate {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<{ url: string; headers: Record<string, string>; body?: { level?: unknown } }>();
    const isReveal = req.url.split('?')[0].endsWith('/reveal');
    if (isReveal && req.body?.level !== 'full') return true;
    const session = await this.auth.api.getSession({ headers: new Headers(req.headers) });
    if (!session) throw new UnauthorizedException();
    const kind = isReveal ? 'fullSolutions' : 'checks';
    const userId = session.user.id;
    const now = clock.now();
    const day = athensDay(now); // same day for consume and refund, even across midnight
    if (await consume(this.db, userId, kind, now, day)) {
      // failed requests (4xx/5xx) must not burn quota
      const db = this.db;
      ctx.switchToHttp().getResponse<{ statusCode: number; once: (e: 'finish', f: () => void) => void }>().once('finish', function (this: { statusCode: number }) {
        if (this.statusCode >= 400) refund(db, userId, kind, day, now).catch((e) => new Logger('EntitlementGuard').error(`refund failed: ${e}`));
      });
      return true;
    }
    throw new HttpException({ statusCode: 402, error: 'Payment Required', code: isReveal ? 'FREE_LIMIT_FULL_SOLUTIONS' : 'FREE_LIMIT_CHECKS' }, 402);
  }
}
