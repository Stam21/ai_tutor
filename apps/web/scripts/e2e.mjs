/* global process, console */
// Runs the Playwright configs, passing CLI args through. With args, a config runs only if `--list` finds a match,
// because Playwright exits 1 on "No tests found" and starts a config's webServers even when nothing matches.
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const all = ['playwright.config.ts', 'playwright.retry.config.ts', 'playwright.smoke.config.ts'];
let ran = 0;
for (const cfg of all) {
  if (args.length) {
    const l = spawnSync('npx', ['playwright', 'test', '-c', cfg, '--list', ...args], {
      stdio: 'ignore',
    });
    if (l.status !== 0) continue;
  }
  ran++;
  const r = spawnSync('npx', ['playwright', 'test', '-c', cfg, ...args], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
if (!ran) {
  console.error(`No tests found for: ${args.join(' ')}`);
  process.exit(1);
}
