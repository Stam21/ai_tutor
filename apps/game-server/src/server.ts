import { matchMaker, Server } from '@colyseus/core';
import { RedisDriver } from '@colyseus/redis-driver';
import { RedisPresence } from '@colyseus/redis-presence';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { api } from './api.ts';
import { BattleRoom, FriendRoom } from './battle-room.ts';
import { EscapeRoom, PrivateEscapeRoom } from './escape-room.ts';
import { QueueRoom } from './queue-room.ts';

const HEARTBEAT_MS = 5000; // the API gives a server up after 15 s

export async function startServer(port: number, gracefullyShutdown = true) {
  const redis = process.env.REDIS_URL;
  const server = new Server({
    greet: false,
    gracefullyShutdown,
    transport: new WebSocketTransport({ maxPayload: 4096, pingInterval: 5000, pingMaxRetries: 2 }),
    publicAddress: process.env.PUBLIC_ADDRESS || undefined,
    ...(redis ? { presence: new RedisPresence(redis), driver: new RedisDriver(redis) } : {}),
    express: (app) => {
      app.get('/health', (_req, res) => void res.json({ ok: true }));
    },
  });
  server.define('queue', QueueRoom).filterBy(['subject', 'schoolClass'] as never);
  server.define('battle', BattleRoom);
  server.define('friend', FriendRoom);
  server.define('escape', EscapeRoom).filterBy(['room'] as never);
  server.define('escape-friends', PrivateEscapeRoom);
  await server.listen(port);
  const beat = () =>
    api
      .heartbeat(matchMaker.processId)
      .catch((e: Error) => console.error('heartbeat failed:', e.message));
  void beat();
  const timer = setInterval(beat, HEARTBEAT_MS);
  server.onShutdown(() => clearInterval(timer));
  return server;
}
