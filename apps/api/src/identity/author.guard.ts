import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Auth } from './auth';
import { AUTH } from './auth.token';

// The single role check for all /api/cms/* routes: admin or author only.
@Injectable()
export class AuthorGuard implements CanActivate {
  constructor(@Inject(AUTH) private readonly auth: Auth) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx
      .switchToHttp()
      .getRequest<{ headers: Record<string, string>; user?: unknown }>();
    const session = await this.auth.api.getSession({ headers: new Headers(req.headers) });
    if (!session) throw new UnauthorizedException();
    const role = (session.user as { role?: string }).role;
    if (role !== 'admin' && role !== 'author') throw new ForbiddenException();
    req.user = session.user; // read by CMS handlers for creator/approver checks
    return true;
  }
}
