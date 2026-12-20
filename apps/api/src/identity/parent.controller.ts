import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers as HeadersParam,
  HttpCode,
  Inject,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { DB } from '../db.module';
import type { Db } from '../db';
import type { Auth } from './auth';
import { user } from './schema';
import { AUTH } from './auth.token';
import { defaultEmail } from './email';
import { childrenWithNames, inviteStudent, redeemParentLink, requestParentLink } from './parent';

const body = z.object({ token: z.string().min(20).max(100) });

@Controller('parent-link')
export class ParentController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  private async userId(headers: Record<string, string>) {
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    if (!session) throw new UnauthorizedException();
    return session.user.id;
  }

  private async parentId(headers: Record<string, string>) {
    const id = await this.userId(headers);
    const [u] = await this.db.select({ role: user.role }).from(user).where(eq(user.id, id));
    if (u?.role !== 'parent') throw new ForbiddenException();
    return id;
  }

  @Get('children')
  async children(@HeadersParam() headers: Record<string, string>) {
    return childrenWithNames(this.db, await this.parentId(headers));
  }

  @Post('invite')
  @HttpCode(200)
  async invite(@Body() raw: unknown, @HeadersParam() headers: Record<string, string>) {
    const id = await this.parentId(headers);
    const res = await inviteStudent(
      this.db,
      defaultEmail,
      id,
      (raw as { studentEmail?: unknown } | null)?.studentEmail,
    );
    if (!res.ok) throw new BadRequestException('Μη έγκυρο email.');
    return { ok: true };
  }

  @Post('request')
  @HttpCode(200)
  async request(@Body() raw: unknown, @HeadersParam() headers: Record<string, string>) {
    const parentEmail = (raw as { parentEmail?: unknown } | null)?.parentEmail;
    const res = await requestParentLink(
      this.db,
      defaultEmail,
      await this.userId(headers),
      parentEmail,
    );
    if (!res.ok) throw new BadRequestException(res.error);
    return { ok: true };
  }

  // POST, not GET: email scanners prefetch GET links.
  @Post('accept')
  @HttpCode(200)
  async accept(@Body() raw: unknown, @HeadersParam() headers: Record<string, string>) {
    const id = await this.userId(headers);
    const parsed = body.safeParse(raw);
    if (!parsed.success || !(await redeemParentLink(this.db, id, parsed.data.token))) {
      throw new BadRequestException('Ο σύνδεσμος δεν είναι έγκυρος ή έχει λήξει.');
    }
    return { ok: true };
  }
}
