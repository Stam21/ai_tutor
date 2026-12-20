import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../db';
import { ClickhouseRelay, CONSUMER } from './clickhouse-relay';
import { emit, readBatch, type DomainEvent } from './events';
import { outbox } from './schema';

const ev = {
  type: 'hint_used',
  version: 1,
  payload: { user_id: 'u', objective_ids: [1], duration_ms: 5, correct: null, client: 'web' },
} as DomainEvent;

describe('clickhouse relay', () => {
  let db: Db;
  let srv: Server;
  let relay: ClickhouseRelay;
  const batches: string[][] = [];
  let status = 200;
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    srv = createServer((req, res) => {
      let b = '';
      req.on('data', (c) => (b += c));
      req.on('end', () => {
        if (status === 200) batches.push(b.split('\n'));
        res.statusCode = status;
        res.end();
      });
    });
    await new Promise<void>((r) => srv.listen(0, r));
    relay = new ClickhouseRelay(db);
    relay.url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
    relay.intervalMs = 100;
  });
  afterAll(() => {
    relay.onModuleDestroy();
    srv.close();
  });
  // First un-relayed event id, null when the cursor has caught up.
  const pending = async () => (await readBatch(db, CONSUMER, 1))[0]?.id ?? null;

  it('is a no-op without a url', async () => {
    const r = new ClickhouseRelay(db);
    r.url = undefined;
    await r.tick();
    r.start();
    expect(batches).toHaveLength(0);
  });

  it('a 500 keeps the cursor, the next tick resends the same batch', async () => {
    await emit(db, ev);
    const first = await pending();
    status = 500;
    await relay.tick();
    expect(await pending()).toBe(first);
    expect(batches).toHaveLength(0);
    status = 200;
    await relay.tick();
    expect(batches).toHaveLength(1);
    expect(JSON.parse(batches[0][0]).id).toBe(first);
    expect(await pending()).toBeNull();
  });

  it('relays 2500 events in 3 batches and acks the last id', async () => {
    batches.length = 0;
    await db
      .insert(outbox)
      .values(
        Array.from({ length: 2500 }, () => ({ type: ev.type, version: 1, payload: ev.payload })),
      );
    await relay.tick();
    expect(batches.map((b) => b.length)).toEqual([1000, 1000, 500]);
    const last = JSON.parse(batches[2][499]).id;
    expect(await pending()).toBeNull();
    expect(await relay.oldestAgeSeconds()).toBeNull();
    await emit(db, ev);
    expect(await pending()).toBeGreaterThan(last); // cursor sat exactly at the last relayed id
  });

  it('an event emitted while the timer runs arrives within 10s', async () => {
    batches.length = 0;
    await relay.tick();
    relay.start();
    await emit(db, ev);
    await expect.poll(() => batches.length, { timeout: 10000 }).toBeGreaterThan(0);
    relay.onModuleDestroy();
  });

  const ddl = () =>
    readFileSync('clickhouse/001_events.sql', 'utf8')
      .split(/;\s*$/m)
      .map((s) => s.trim())
      .filter(Boolean);

  it('DDL splits into whole statements', () => {
    const stmts = ddl();
    expect(stmts).toHaveLength(5);
    for (const s of stmts) expect(s).toMatch(/^CREATE /);
  });

  it.skipIf(!process.env.CLICKHOUSE_URL)('DDL applies to a real ClickHouse', async () => {
    for (const stmt of ddl()) {
      const res = await fetch(process.env.CLICKHOUSE_URL!, { method: 'POST', body: stmt });
      expect(res.ok, await res.text()).toBe(true);
    }
  });
});
