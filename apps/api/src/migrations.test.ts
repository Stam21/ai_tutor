import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { createDb } from './db';
import * as content from './content/schema';
import * as curriculum from './curriculum/schema';
import * as identity from './identity/schema';
import * as practice from './practice/schema';
import * as games from './games/schema';
import * as community from './community/schema';
import * as tutor from './tutor/schema';
import * as events from './events/schema';
import * as marketplace from './marketplace/schema';
import * as progress from './progress/schema';

const dir = path.join(__dirname, '../drizzle');

describe('migrations', () => {
  it('journal, SQL files and snapshots agree', () => {
    const journal = JSON.parse(readFileSync(path.join(dir, 'meta/_journal.json'), 'utf8')) as {
      entries: { idx: number; tag: string }[];
    };
    const tags = journal.entries.map((e) => e.tag);
    expect(journal.entries.map((e) => e.idx)).toEqual(tags.map((_, i) => i));
    expect(
      readdirSync(dir)
        .filter((f) => f.endsWith('.sql'))
        .map((f) => f.slice(0, -4))
        .sort(),
    ).toEqual(tags);
    const snaps = readdirSync(path.join(dir, 'meta'))
      .filter((f) => f.endsWith('_snapshot.json'))
      .map((f) => f.slice(0, 4))
      .sort();
    expect(snaps).toEqual(tags.map((t) => t.slice(0, 4)));
    // snapshots chain: each prevId is the previous snapshot's id
    const s = snaps.map(
      (n) =>
        JSON.parse(readFileSync(path.join(dir, `meta/${n}_snapshot.json`), 'utf8')) as {
          id: string;
          prevId: string;
        },
    );
    s.forEach((x, i) => i > 0 && expect(x.prevId).toBe(s[i - 1].id));
  });

  it('applies in order on a fresh database and matches the schema (tables and columns)', async () => {
    const db = await createDb({ url: '', pgliteDir: 'memory://' });
    const applied = (await db.execute(
      sql`select count(*)::int as n from drizzle.__drizzle_migrations`,
    )) as unknown as { rows: { n: number }[] };
    expect((applied.rows[0] as { n: number }).n).toBe(
      readdirSync(dir).filter((f) => f.endsWith('.sql')).length,
    );
    const cols = (
      (await db.execute(
        sql`select table_schema as s, table_name as t, column_name as c from information_schema.columns where table_schema in ('identity','curriculum','content','practice','progress','marketplace','events','games','community','tutor')`,
      )) as unknown as { rows: unknown[] }
    ).rows as { s: string; t: string; c: string }[];
    const actual = new Set(cols.map((r) => `${r.s}.${r.t}.${r.c}`));
    const expected = new Set<string>();
    for (const mod of [
      identity,
      curriculum,
      content,
      practice,
      progress,
      marketplace,
      events,
      games,
      community,
      tutor,
    ])
      for (const v of Object.values(mod)) {
        if (typeof v !== 'object' || v === null || !(Symbol.for('drizzle:IsDrizzleTable') in v))
          continue;
        const c = getTableConfig(v as PgTable);
        for (const col of c.columns) expected.add(`${c.schema ?? 'public'}.${c.name}.${col.name}`);
      }
    expect(expected.size).toBeGreaterThan(30);
    expect([...actual].sort()).toEqual([...expected].sort());
  });
});
