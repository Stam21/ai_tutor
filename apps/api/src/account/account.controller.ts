import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Headers as HeadersParam,
  HttpCode,
  Inject,
  InternalServerErrorException,
  Logger,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { DB } from '../db.module';
import type { Db } from '../db';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { eraseAccount } from './account';

const body = z.object({ confirm: z.literal(true) });

@Controller('account')
export class AccountController {
  private readonly log = new Logger('Account');
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  @Post('delete')
  @HttpCode(200)
  async delete(
    @Body() raw: unknown,
    @HeadersParam() headers: Record<string, string>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    if (!session) throw new UnauthorizedException();
    if (!body.safeParse(raw).success) throw new BadRequestException();
    // shortcut: staff accounts are erased manually, add content reassignment when teachers self-serve (Sprint 8)
    const role = (session.user as { role?: string }).role;
    if (role === 'author' || role === 'admin') throw new ConflictException('STAFF_ACCOUNT');
    try {
      await eraseAccount(this.db, session.user.id);
      this.log.log(`account erased id=${session.user.id}`); // a restored backup has it again: docs/runbook.md
    } catch (e) {
      this.log.error(`erasure failed: ${(e as Error).message}`);
      throw new InternalServerErrorException();
    }
    // the sessions are gone with the user row; expire the browser's cookies too
    for (const m of (req.headers.cookie ?? '').matchAll(
      /(?:^|;\s*)([^=;\s]*better-auth[^=;\s]*)=/g,
    ))
      res.clearCookie(m[1], { path: '/' });
    return { ok: true };
  }
}
