import type { Client } from '@colyseus/sdk';

const NO_ROOM = 522; // Colyseus ErrorCode.MATCHMAKE_INVALID_ROOM_ID: unknown code, or the room is full
class Refused extends Error {
  constructor(readonly key: string) {
    super(key);
  }
}

/** Gets a one-minute token from the API and returns a client for the game server it names. */
export async function gameClient(choice: object = {}): Promise<Client> {
  const res = await fetch('/api/games/token', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(choice),
  });
  if (res.status === 409) throw new Refused((await res.json()).message);
  if (res.status === 503) throw new Refused('off');
  if (!res.ok) throw new Refused('generic');
  const { token, url } = await res.json();
  const sdk = await import('@colyseus/sdk');
  const client = new sdk.Client(url);
  client.auth.token = token;
  return client;
}

/** The key of the message for a failed connection. */
export function connectError(e: unknown) {
  const { message, code } = e as { message?: string; code?: number };
  if (e instanceof Refused) return e.key;
  if (message === 'self' || message === 'full') return message;
  return code === NO_ROOM ? 'no-room' : 'generic';
}
