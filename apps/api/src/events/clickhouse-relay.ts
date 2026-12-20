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
        await this.insert(lines.join('\n'));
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

  // shortcut: a lost insert response or failed ack resends the batch; events_raw dedups (ReplacingMergeTree) but the SummingMergeTree views double-count, upgrade to insert_deduplication_token
  private async insert(body: string) {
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
    const res = await fetch(u, {
      method: 'POST',
      body,
      headers,
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`ClickHouse HTTP ${res.status}`);
  }
}
