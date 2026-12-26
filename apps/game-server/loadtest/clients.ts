// One process with `rooms` pairs of players. Reports the time from sending an answer to seeing it confirmed.
import { Client, type Room } from '@colyseus/sdk';
import { SignJWT } from 'jose';
import { config, QUESTIONS } from '../src/config.ts';

const [port, rooms, worker, rampMs] = process.argv.slice(2).map(Number);
const latencies: number[] = [];
let finished = 0;
const errors: string[] = [];

async function connect(sub: string, join: (c: Client) => Promise<Room>) {
  const c = new Client(`ws://127.0.0.1:${port}`);
  c.auth.token = await new SignJWT({
    subject: 'math',
    chapter: null,
    schoolClass: 'C',
    rating: 1500,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setAudience('game-server')
    .setExpirationTime('60s')
    .sign(new TextEncoder().encode(config.secret));
  return join(c);
}
function play(room: Room) {
  let me = -1;
  let sentAt = 0;
  return new Promise<void>((done) => {
    room.onMessage('*', (type, m) => {
      if (type === 'players') me = m.me;
      else if (type === 'question')
        setTimeout(
          () => {
            sentAt = performance.now();
            room.send('answer', { n: m.n, answer: { type: 'choices', selected: [1] } });
          },
          1000 + Math.random() * 3000,
        );
      else if (type === 'locked' && m.player === me) latencies.push(performance.now() - sentAt);
      else if (type === 'end') {
        finished++;
        done();
      }
    });
    room.onLeave(() => done());
  });
}
async function battle(i: number) {
  await new Promise((r) => setTimeout(r, (i / rooms) * rampMs));
  const a = await connect(`w${worker}-${i}-a`, (c) => c.create('friend'));
  const playing = play(a);
  const b = await connect(`w${worker}-${i}-b`, (c) => c.joinById(a.roomId));
  await Promise.all([playing, play(b)]);
}
await Promise.all(
  Array.from({ length: rooms }, (_, i) =>
    battle(i).catch((e: Error) => void errors.push(e.message)),
  ),
);
process.send!({ latencies, finished, errors, expected: rooms * 2 * QUESTIONS });
process.disconnect!();
