import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { ESCAPE_DRAFTS, ESCAPE_ROOMS } from '@ai-tutor/content-schema/escape-rooms';
import { objectiveIdsForSectionRef } from '../curriculum/curriculum';
import { seedCurriculum } from '../curriculum/seed';
import { createDb, type Db } from '../db';
import { user } from '../identity/schema';
import { processMasteryBatch } from '../progress/mastery-worker';
import { mastery } from '../progress/schema';
import { eraseUser } from './erase';
import {
  escapeRooms,
  listRooms,
  moveRoom,
  myEscapes,
  openEscape,
  saveRoom,
  seedEscapeRooms,
  storeRun,
} from './escape';
import { escapePlayer, escapeRun } from './schema';

const { draft } = ESCAPE_DRAFTS[0];
const code = (r: { ok: boolean; status?: number }) => (r.ok ? 200 : r.status);

describe('escape rooms', () => {
  let db: Db;
  const run = (players: { id: string; solved?: string[] }[], id: string = crypto.randomUUID()) => ({
    ...{ id, room: 'analysi', won: true, ms: 900_000, hints: 1, wrong: 2 },
    players: players.map((p) => ({
      id: p.id,
      shared: 1,
      solved: (p.solved ?? []).map((puzzle) => ({ puzzle, ms: 60_000 })),
    })),
  });
  const known = async (userId: string, ref: string) => {
    await processMasteryBatch(db);
    const [id] = await objectiveIdsForSectionRef(db, ref);
    const [m] = await db
      .select()
      .from(mastery)
      .where(and(eq(mastery.userId, userId), eq(mastery.objectiveId, id)));
    return m?.attempts ?? 0;
  };

  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    await seedCurriculum(db);
    await seedEscapeRooms(db, 'published');
    await seedEscapeRooms(db, 'published'); // again: nothing happens
    for (const id of ['a', 'b', 'c'])
      await db.insert(user).values({ id, name: id, email: `${id}@x.example`, schoolClass: 'C' });
  });

  it('links every puzzle of the first rooms to a real section', async () => {
    for (const p of ESCAPE_ROOMS.flatMap((r) => r.puzzles))
      if (p.id !== 'door')
        expect((await objectiveIdsForSectionRef(db, p.section!)).length, p.id).toBeGreaterThan(0);
  });

  it('lists rooms without answers and gives the game server the whole room', async () => {
    const rooms = await escapeRooms(db);
    expect(rooms).toHaveLength(4);
    expect(Object.keys(rooms[0]).sort()).toEqual(['id', 'story', 'subjects', 'title']);
    expect(await openEscape(db, 'analysi')).toEqual(ESCAPE_ROOMS[0]);
    expect(await openEscape(db, 'nope')).toBeNull();
  });

  it('stores a run once; only the first run and only the solver count for mastery', async () => {
    const r = run([{ id: 'a', solved: ['orio', 'door'] }, { id: 'b' }, { id: 'erased' }]);
    await storeRun(db, r);
    await storeRun(db, r);
    expect(await db.select().from(escapeRun)).toHaveLength(1);
    expect(await db.select().from(escapePlayer)).toHaveLength(2);
    expect([await known('a', 'math/1.5'), await known('b', 'math/1.5')]).toEqual([1, 0]);
    await storeRun(
      db,
      run([
        { id: 'a', solved: ['orio'] },
        { id: 'b', solved: ['orio'] },
      ]),
    );
    expect([await known('a', 'math/1.5'), await known('b', 'math/1.5')]).toEqual([1, 0]);
    const mine = await myEscapes(db, 'a');
    expect(mine).toHaveLength(2);
    expect(mine[1]).toMatchObject({ title: draft.title, won: true, team: 3, solved: 2 });
    await eraseUser(db, 'a');
    expect(await myEscapes(db, 'a')).toEqual([]);
    expect(await myEscapes(db, 'b')).toHaveLength(2);
  });

  it('lets authors build a room; someone else has to publish it, and only if it can be played', async () => {
    const made = await saveRoom(db, null, { ...draft, title: 'Νέο', puzzles: [], rules: [] }, 'w1');
    if (!made.ok) throw new Error('not saved');
    const { id } = made.value;
    expect(code(await moveRoom(db, id, { to: 'review' }, 'w1'))).toBe(400);
    expect(code(await saveRoom(db, id, { ...draft, title: '' }, 'w1'))).toBe(400);
    expect(code(await saveRoom(db, 'nope', draft, 'w1'))).toBe(404);
    expect(code(await saveRoom(db, id, { ...draft, title: 'Νέο' }, 'w1'))).toBe(200);
    expect(code(await moveRoom(db, id, { to: 'published' }, 'w2'))).toBe(409);
    expect(code(await moveRoom(db, id, { to: 'review' }, 'w1'))).toBe(200);
    expect(code(await moveRoom(db, id, { to: 'published' }, 'w1'))).toBe(403);
    expect(await openEscape(db, id)).toBeNull();
    expect(code(await moveRoom(db, id, { to: 'published' }, 'w2'))).toBe(200);
    expect((await openEscape(db, id))!.title).toBe('Νέο');
    // an edit is not played before the next approval
    await saveRoom(db, id, { ...draft, title: 'Νεότερο' }, 'w2');
    expect((await openEscape(db, id))!.title).toBe('Νέο');
    expect((await listRooms(db)).find((r) => r.id === id)).toMatchObject({
      status: 'draft',
      playable: true,
    });
    expect(code(await moveRoom(db, id, { to: 'archived' }, 'w2'))).toBe(200);
    expect(await openEscape(db, id)).toBeNull();
    expect(code(await saveRoom(db, id, draft, 'w2'))).toBe(409);
  });
});
