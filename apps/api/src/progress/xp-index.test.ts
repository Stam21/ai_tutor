import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { createDb } from '../db';

describe('xp worker outbox lookups', () => {
  it('reveal and correct_100 queries use an index, not a scan', async () => {
    const db = await createDb({ url: '', pgliteDir: 'memory://' });
    await db.execute(
      sql`insert into events.outbox (type, version, payload) select 'exercise_attempted', 1, jsonb_build_object('user_id', 'u' || (g % 50), 'correct', true) from generate_series(1, 2000) g`,
    );
    await db.execute(sql`analyze events.outbox`);
    const plan = async (q: ReturnType<typeof sql>) =>
      JSON.stringify(((await db.execute(sql`explain ${q}`)) as unknown as { rows: object[] }).rows);
    const reveal = await plan(
      sql`select 1 from events.outbox where type = 'step_revealed' and payload->>'user_id' = 'u1' and id < 1500 and id > coalesce((select max(id) from events.outbox where type = 'exercise_attempted' and payload->>'user_id' = 'u1' and id < 1500), 0) limit 1`,
    );
    const count = await plan(
      sql`select count(*)::int as c from events.outbox where type = 'exercise_attempted' and id <= 1500 and payload->>'user_id' = 'u1' and payload->>'correct' = 'true'`,
    );
    expect(reveal).toContain('outbox_type_user_idx');
    expect(count).toContain('outbox_correct_user_idx');
    expect(count).not.toContain('Seq Scan');
  });
});
