import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDb } from '../db';
import { ClickhouseRelay } from './clickhouse-relay';
import { emit, type DomainEvent } from './events';

const ev = {
  type: 'hint_used',
  version: 1,
  payload: { user_id: 'u', objective_ids: [1], duration_ms: 5, correct: null, client: 'web' },
} as DomainEvent;

describe('clickhouse relay dedup token', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('resending the same batch sends the same insert_deduplication_token', async () => {
    const db = await createDb({ url: '', pgliteDir: 'memory://' });
    await emit(db, ev);
    await emit(db, ev);
    const urls: URL[] = [];
    let ok = false;
    vi.stubGlobal('fetch', async (u: URL) => {
      urls.push(u);
      return new Response('', { status: ok ? 200 : 500 });
    });
    const relay = new ClickhouseRelay(db);
    relay.url = 'http://ch.invalid:8123';
    await relay.tick(); // fails, cursor stays
    ok = true;
    await relay.tick(); // resend
    expect(urls).toHaveLength(2);
    const tokens = urls.map((u) => u.searchParams.get('insert_deduplication_token'));
    expect(tokens[0]).toMatch(/^outbox-\d+-\d+$/);
    expect(tokens[1]).toBe(tokens[0]);
  });
});
