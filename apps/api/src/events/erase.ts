import { sql } from 'drizzle-orm';
import type { Db } from '../db';
import { outbox } from './schema';

// events_raw plus the aggregate tables that carry user_id (daily_objective_agg has none)
const CH_TABLES = ['events_raw', 'daily_user_agg'];

/** Deletes the user's outbox rows (consumer offsets untouched) and, when CLICKHOUSE_URL is set, their ClickHouse rows. Idempotent. */
export async function eraseUser(db: Db, userId: string, fetchFn: typeof fetch = fetch) {
  await db.delete(outbox).where(sql`${outbox.payload}->>'user_id' = ${userId}`);
  const url = process.env.CLICKHOUSE_URL;
  if (!url) return;
  const u = new URL(url);
  const headers: Record<string, string> = {};
  if (u.username)
    headers.authorization =
      'Basic ' +
      Buffer.from(`${decodeURIComponent(u.username)}:${decodeURIComponent(u.password)}`).toString(
        'base64',
      );
  u.username = u.password = '';
  for (const t of CH_TABLES) {
    const q = new URL(u);
    q.searchParams.set('query', `ALTER TABLE ${t} DELETE WHERE user_id = {uid:String}`);
    q.searchParams.set('param_uid', userId);
    const res = await fetchFn(q, { method: 'POST', headers, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`ClickHouse HTTP ${res.status}`);
  }
}
