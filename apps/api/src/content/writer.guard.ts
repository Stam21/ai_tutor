import {
  type CanActivate,
  ConflictException,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { Db } from '../db';
import { DB } from '../db.module';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { inLiveProduct, isTeacher } from '../marketplace/access';
import { exercise } from './schema';

/** The exercise editor: staff, and approved teachers for their own exercises only. A teacher never publishes: staff review does. */
@Injectable()
export class WriterGuard implements CanActivate {
  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(DB) private readonly db: Db,
  ) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<{
      headers: Record<string, string>;
      params: { id?: string };
      body?: { to?: unknown };
      user?: unknown;
      ownerId?: string; // set for a teacher: handlers list and create only their own
    }>();
    const session = await this.auth.api.getSession({ headers: new Headers(req.headers) });
    if (!session) throw new UnauthorizedException();
    req.user = session.user;
    const { id: userId, role } = session.user as { id: string; role?: string };
    if (role === 'admin' || role === 'author') return true;
    if (!(await isTeacher(this.db, userId))) throw new ForbiddenException();
    req.ownerId = userId;
    const id = Number(req.params.id);
    if (Number.isInteger(id)) {
      const [ex] = await this.db
        .select({ ownerId: exercise.ownerId })
        .from(exercise)
        .where(eq(exercise.id, id));
      if (ex?.ownerId !== userId) throw new NotFoundException();
      if (req.body?.to === 'published') throw new ForbiddenException();
      if (req.body?.to === 'archived' && (await inLiveProduct(this.db, id)))
        throw new ConflictException('in a product');
    }
    return true;
  }
}
