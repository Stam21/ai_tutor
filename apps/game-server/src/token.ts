import { ErrorCode, ServerError } from '@colyseus/core';
import { jwtVerify } from 'jose';
import { z } from 'zod';
import { config } from './config.ts';

const claims = z.object({
  sub: z.string().min(1),
  subject: z.string().min(1).nullable(),
  chapter: z.number().int().positive().nullable(),
  schoolClass: z.string().min(1),
  rating: z.number(),
  chat: z.boolean().default(false), // a community member who may write to friends
});
export type Player = z.infer<typeof claims>;

/** The API vouches for the player (60 s token); nothing else a client says about itself is used. */
export async function verifyToken(token: string | undefined): Promise<Player> {
  try {
    const { payload } = await jwtVerify(token ?? '', new TextEncoder().encode(config.secret), {
      audience: 'game-server',
      algorithms: ['HS256'],
    });
    return claims.parse(payload);
  } catch {
    throw new ServerError(ErrorCode.AUTH_FAILED, 'invalid token');
  }
}
