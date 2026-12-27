import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { sql } from 'drizzle-orm';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import * as content from './content/schema';
import * as curriculum from './curriculum/schema';
import * as practice from './practice/schema';
import * as progress from './progress/schema';
import * as marketplace from './marketplace/schema';
import * as identity from './identity/schema';
import * as games from './games/schema';
import * as community from './community/schema';
import * as tutor from './tutor/schema';
import * as events from './events/schema';

const schema = {
  ...identity,
  ...curriculum,
  ...content,
  ...practice,
  ...progress,
  ...marketplace,
  ...games,
  ...community,
  ...tutor,
  ...events,
};

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const migrationsFolder = path.join(__dirname, '../drizzle');

// shortcut: embedded PGlite when DATABASE_URL is unset (no Docker/Postgres locally); production must set DATABASE_URL.
export async function createDb({
  url = process.env.DATABASE_URL,
  pgliteDir = '.pglite',
} = {}): Promise<Db> {
  if (url) {
    const db = drizzlePg(url, { schema });
    await migratePg(db, { migrationsFolder });
    return db;
  }
  const db = drizzlePglite(new PGlite(pgliteDir, { extensions: { pg_trgm } }), { schema });
  await migratePglite(db, { migrationsFolder });
  return db;
}

export const ping = (db: Db) => db.execute(sql`select 1`);
