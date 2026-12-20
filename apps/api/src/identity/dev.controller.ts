import { BadRequestException, Body, Controller, Inject, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { serializeSignedCookie } from 'better-call';
import { z } from 'zod';
import { DEV_AUTHOR_ID, DEV_REVIEWER_ID } from '../content/seed';
import type { Auth } from './auth';
import { AUTH } from './auth.token';

const signInBody = z
  .object({ user: z.enum(['author', 'reviewer']).default('author') })
  .default({ user: 'author' });

// Dev only: a real Better Auth session for the seeded author, no password. Never registered in production.
@Controller('dev')
export class DevController {
  constructor(@Inject(AUTH) private readonly auth: Auth) {}

  @Post('sign-in')
  async signIn(@Res({ passthrough: true }) res: Response, @Body() raw?: unknown) {
    const parsed = signInBody.safeParse(raw && Object.keys(raw as object).length ? raw : undefined);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues);
    const { user } = parsed.data;
    const ctx = await this.auth.$context;
    const session = await ctx.internalAdapter.createSession(
      user === 'reviewer' ? DEV_REVIEWER_ID : DEV_AUTHOR_ID,
    );
    const { name, attributes } = ctx.authCookies.sessionToken;
    res.append(
      'set-cookie',
      await serializeSignedCookie(name, session.token, ctx.secret, {
        ...attributes,
        maxAge: ctx.sessionConfig.expiresIn,
      }),
    );
    return { ok: true };
  }
}

// The route exists only outside production, so production answers 404 from the router.
export const devControllers = (env = process.env.NODE_ENV) =>
  env === 'production' ? [] : [DevController];
