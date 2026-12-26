import type { IncomingMessage } from 'node:http';

export const CLIENT_IP_HEADER = 'x-client-ip';

/**
 * Vercel and Render each add an address to x-forwarded-for, and Better Auth ignores a header with several, which put
 * every visitor in one sign-in limit. The first entry is the visitor. Always overwritten, so a client cannot send its own.
 * shortcut: someone who calls the API host directly can fake the first entry, so sign-in is also limited per email (auth.ts); lock the API to Vercel if abuse shows up.
 */
export function setClientIp(req: IncomingMessage) {
  const forwarded = String(req.headers['x-forwarded-for'] ?? '')
    .split(',')[0]
    .trim();
  req.headers[CLIENT_IP_HEADER] = forwarded || req.socket.remoteAddress;
}
