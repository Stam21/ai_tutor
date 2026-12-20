import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '../../..');
const SKIP = new Set(['NODE_ENV', 'VITEST', 'NEXT_RUNTIME']); // set by the runtime/test runner, not by the owner
const SKIP_DIRS = new Set(['node_modules', '.next', 'dist', 'e2e', 'shots', '.turbo']);

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return SKIP_DIRS.has(e.name) ? [] : files(p);
    return /\.(ts|tsx|mjs)$/.test(e.name) && !/\.test\.|^playwright/.test(e.name) ? [p] : [];
  });
}

function missing(app: string, src: string) {
  const example = readFileSync(path.join(root, app, '.env.example'), 'utf8');
  const listed = new Set([...example.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]));
  const used = new Set(
    files(path.join(root, src)).flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)].map((m) => m[1]),
    ),
  );
  return [...used].filter((n) => !SKIP.has(n) && !n.startsWith('E2E_') && !listed.has(n));
}

describe('.env.example completeness', () => {
  it('apps/api lists every process.env name', () =>
    expect(missing('apps/api', 'apps/api/src')).toEqual([]));
  it('apps/web lists every process.env name', () =>
    expect(missing('apps/web', 'apps/web')).toEqual([]));
});
