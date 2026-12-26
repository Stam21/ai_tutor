// The real game server with a stand-in for the API calls, so only the game server is measured.
import { matchMaker } from '@colyseus/core';
import { api } from '../src/api.ts';
import { QUESTIONS, timing } from '../src/config.ts';
import { startServer } from '../src/server.ts';

const [port, startDelay] = process.argv.slice(2).map(Number);
timing.start = startDelay; // long enough for all rooms to be open before the first question
timing.reveal = 1000; // more messages per second than in a real match

let id = 0;
let active = 0;
let peak = 0;
api.heartbeat = async () => new Response();
api.void = async () => new Response();
api.start = async () => ({
  matchId: ++id,
  players: [0, 1].map((i) => ({ label: `Μαθητής #${i}`, rating: 1500, bot: false })),
  questions: Array.from({ length: QUESTIONS }, () => ({
    blocks: [{ type: 'part', label: 'α', prompt: 'Ερώτηση '.repeat(30), answerRef: 'a' }],
    spec: { a: { kind: 'mcq', options: ['x', 'y'], correct: 1 } },
    inputs: { a: { kind: 'mcq', options: ['x', 'y'] } },
  })),
  bot: null,
});
api.result = async () => ({ scores: [0, 0], deltas: [0, 0] });

await startServer(port, false);
matchMaker
  .getHandler('friend')
  .on('create', () => (peak = Math.max(peak, ++active)))
  .on('dispose', () => active--);
process.on('message', () =>
  process.send!({
    peak,
    rssMb: process.memoryUsage().rss >> 20,
    cpuS: process.cpuUsage().user / 1e6,
  }),
);
process.send!('ready');
