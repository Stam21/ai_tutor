import { createHash, timingSafeEqual } from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';

const env = (name: 'GAME_SERVER_SECRET' | 'GAME_SERVER_URL', dev: string) => {
  const v = process.env[name];
  if (v) return v;
  // Production without a game server: battles are off, everything else works.
  if (process.env.NODE_ENV === 'production')
    throw new ServiceUnavailableException('Battles are not configured');
  return dev;
};
export const gameSecret = () => {
  const s = env('GAME_SERVER_SECRET', 'dev-game-server-secret-not-for-production');
  if (s.length < 32) throw new ServiceUnavailableException('GAME_SERVER_SECRET is too short');
  return s;
};
export const gameServerUrl = () => env('GAME_SERVER_URL', 'http://localhost:2567');

const digest = (s: string) => createHash('sha256').update(s).digest();
export const isGameServer = (authorization: string | undefined) =>
  timingSafeEqual(digest(authorization ?? ''), digest(`Bearer ${gameSecret()}`));
