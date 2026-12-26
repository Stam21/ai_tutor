// npm run loadtest -w game-server [-- <rooms>]: exits 1 when p95 >= 100 ms or any battle did not finish.
import { type ChildProcess, fork } from 'node:child_process';
import { availableParallelism } from 'node:os';

const rooms = Number(process.argv[2] ?? 1000);
const PORT = 25680;
const RAMP_MS = rooms * 15;
const workers = Math.min(4, Math.max(1, availableParallelism() - 1), rooms);

const script = (name: string, args: unknown[]) =>
  fork(new URL(name, import.meta.url), args.map(String), {
    stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
  });
const message = <T>(p: ChildProcess) =>
  new Promise<T>((ok, fail) => {
    p.once('message', (m) => ok(m as T));
    p.once('exit', (code) => fail(new Error(`process ended early (${code})`)));
  });

const server = script('server.ts', [PORT, RAMP_MS + 5000]);
await message(server);
type Report = { latencies: number[]; finished: number; errors: string[]; expected: number };
const reports = await Promise.all(
  Array.from({ length: workers }, (_, w) => {
    const share = Math.floor(rooms / workers) + (w < rooms % workers ? 1 : 0);
    return message<Report>(script('clients.ts', [PORT, share, w, RAMP_MS]));
  }),
);
server.send('stats');
const stats = await message<{ peak: number; rssMb: number; cpuS: number }>(server);
server.kill();

const l = reports.flatMap((r) => r.latencies).sort((a, b) => a - b);
const p = (q: number) => Math.round(l[Math.min(l.length - 1, Math.floor(l.length * q))] * 10) / 10;
const finished = reports.reduce((s, r) => s + r.finished, 0);
const errors = reports.flatMap((r) => r.errors);
console.log({
  rooms,
  peakConcurrentRooms: stats.peak,
  finishedPlayers: `${finished}/${rooms * 2}`,
  confirmations: `${l.length}/${reports.reduce((s, r) => s + r.expected, 0)}`,
  latencyMs: { p50: p(0.5), p95: p(0.95), p99: p(0.99), max: p(1) },
  server: { rssMb: stats.rssMb, cpuSeconds: stats.cpuS },
  errors: errors.length ? [...new Set(errors)] : 'none',
});
if (stats.peak < rooms || finished < rooms * 2 || !(p(0.95) < 100)) process.exit(1);
