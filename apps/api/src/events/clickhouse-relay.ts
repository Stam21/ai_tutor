import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { DB } from '../db.module';
import type { Db } from '../db';
import { ack, readBatch } from './events';

export const CONSUMER = 'clickhouse';
const BATCH = 1000;

// shortcut: in-process timer, move to a BullMQ worker when Redis state exists
@Injectable()
export class ClickhouseRelay implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('ClickhouseRelay');
  private timer?: NodeJS.Timeout;
  private running = false;
  url = process.env.CLICKHOUSE_URL;
  intervalMs = 5000;

  constructor(@Inject(DB) private readonly db: Db) {}

  onModuleInit() {
    if (process.env.VITEST) return;
    this.start();
  }

  start() {
    if (!this.url) return void this.log.log('CLICKHOUSE_URL unset, relay disabled');
    this.timer = setInterval(() => void this.tick(), this.intervalMs);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  /** Relays batches until the outbox is drained or an insert fails (cursor then stays, same batch is resent next tick). */
  async tick() {
    if (!this.url || this.running) return;
    this.running = true;
    try {
      for (;;) {
        const rows = await readBatch(this.db, CONSUMER, BATCH);
        if (!rows.length) return;
        const lines = rows.map((r) =>
          JSON.stringify({
            id: r.id,
            type: r.type,
            version: r.version,
            created_at: r.createdAt.toISOString(),
            ...(r.payload as object),
          }),
        );
        await this.insert(lines.join('\n'), `outbox-${rows[0].id}-${rows[rows.length - 1].id}`);
        await ack(this.db, CONSUMER, rows[rows.length - 1].id);
      }
    } catch (e) {
      this.log.error(`relay failed: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  /** Age in seconds of the oldest event not yet relayed, or null. */
  async oldestAgeSeconds() {
    if (!this.url) return null;
    const [oldest] = await readBatch(this.db, CONSUMER, 1);
    return oldest ? Math.round((Date.now() - oldest.createdAt.getTime()) / 1000) : null;
  }

  // shortcut: the token is the batch's outbox id range, so a resend of the same batch dedups; if new rows arrive before a resend the range differs and the overlap can double-count, upgrade by pinning the batch end in consumer state
  private async insert(body: string, token: string) {
    const u = new URL(this.url!);
    const headers: Record<string, string> = {};
    if (u.username)
      headers.authorization =
        'Basic ' +
        Buffer.from(`${decodeURIComponent(u.username)}:${decodeURIComponent(u.password)}`).toString(
          'base64',
        );
    u.username = u.password = '';
    u.searchParams.set('query', 'INSERT INTO events_raw FORMAT JSONEachRow');
    u.searchParams.set('date_time_input_format', 'best_effort');
    u.searchParams.set('insert_deduplicate', '1');
    u.searchParams.set('insert_deduplication_token', token);
    u.searchParams.set('deduplicate_blocks_in_dependent_materialized_views', '1');
    const res = await fetch(u, {
      method: 'POST',
      body,
      headers,
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`ClickHouse HTTP ${res.status}`);
  }
}
