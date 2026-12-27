import {
  CanActivate,
  Logger,
  ExecutionContext,
  HttpException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { DB } from '../db.module';
import type { Db } from '../db';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { hasFullReveal, exerciseOfAttempt } from '../practice/practice';
import { hasBought } from './access';
import { athensDay, consume, refund } from './entitlements';

const sessions = new WeakMap<object, Promise<Awaited<ReturnType<Auth['api']['getSession']>>>>();
/** One getSession per request: the guard and the controller share the request's headers object, so the lookup is cached on it. */
export function sessionOf(auth: Auth, headers: Record<string, string>) {
  let p = sessions.get(headers);
  if (!p) sessions.set(headers, (p = auth.api.getSession({ headers: new Headers(headers) })));
  return p;
}

export const clock = { now: () => new Date() }; // replaceable in tests

/** Free-tier daily limits for POST /practice/check and /practice/reveal (level full). */
@Injectable()
export class EntitlementGuard implements CanActivate {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<{
      url: string;
      headers: Record<string, string>;
      body?: { level?: unknown; attemptId?: unknown; exerciseId?: unknown };
    }>();
    const isReveal = req.url.split('?')[0].endsWith('/reveal');
    if (isReveal && req.body?.level !== 'full') return true;
    const session = await sessionOf(this.auth, req.headers);
    if (!session) throw new UnauthorizedException();
    const attemptId = req.body?.attemptId;
    if (
      isReveal &&
      typeof attemptId === 'number' &&
      (await hasFullReveal(this.db, session.user.id, attemptId))
    )
      return true;
    const exerciseId = !isReveal
      ? req.body?.exerciseId
      : typeof attemptId === 'number'
        ? await exerciseOfAttempt(this.db, session.user.id, attemptId)
        : undefined;
    // what a teacher sold has no daily limit
    if (
      typeof exerciseId === 'number' &&
      Number.isInteger(exerciseId) &&
      (await hasBought(this.db, session.user.id, exerciseId))
    )
      return true;
    const kind = isReveal ? 'fullSolutions' : 'checks';
    const userId = session.user.id;
    const now = clock.now();
    const day = athensDay(now); // same day for consume and refund, even across midnight
    const used = await consume(this.db, userId, kind, now, day);
    if (used) {
      // failed requests (4xx/5xx) must not burn quota; refund only what this request counted
      const db = this.db;
      if (used === 'counted')
        ctx
          .switchToHttp()
          .getResponse<{ statusCode: number; once: (e: 'finish', f: () => void) => void }>()
          .once('finish', function (this: { statusCode: number }) {
            if (this.statusCode >= 400)
              refund(db, userId, kind, day).catch((e) =>
                new Logger('EntitlementGuard').error(`refund failed: ${e}`),
              );
          });
      return true;
    }
    throw new HttpException(
      {
        statusCode: 402,
        error: 'Payment Required',
        code: isReveal ? 'FREE_LIMIT_FULL_SOLUTIONS' : 'FREE_LIMIT_CHECKS',
      },
      402,
    );
  }
}
