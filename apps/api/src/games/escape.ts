import { and, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import { z } from 'zod';
import type { EscapeRoomInfo } from '@ai-tutor/content-schema';
import { buildRoom, escapeDraft, escapeWork } from '@ai-tutor/content-schema/escape-draft';
import { ESCAPE_DRAFTS } from '@ai-tutor/content-schema/escape-rooms';
import type { Result } from '../content/exercises';
import { objectiveIdsForSectionRef } from '../curriculum/curriculum';
import type { Db } from '../db';
import { emit } from '../events/events';
import { schoolClassOf } from '../identity/directory';
import { escapePlayer, escapeRoom, escapeRun } from './schema';

const playable = and(
  isNotNull(escapeRoom.live),
  inArray(escapeRoom.status, ['draft', 'review', 'published']),
);
const SEED_AUTHOR = 'escape-seed'; // no account, so any teacher may approve these rooms

/** Adds the first rooms. Existing rows are never touched: from then on they belong to the CMS. */
export async function seedEscapeRooms(db: Db, status: 'review' | 'published') {
  await db
    .insert(escapeRoom)
    .values(
      ESCAPE_DRAFTS.map(({ id, draft }) => ({
        ...{ id, draft, status, editedBy: SEED_AUTHOR },
        live: status === 'published' ? draft : null,
        updatedAt: new Date(),
      })),
    )
    .onConflictDoNothing();
}

// ---- players ----

/** Rooms that can be played. Titles and stories only, never the answers. */
export async function escapeRooms(db: Db): Promise<EscapeRoomInfo[]> {
  const rows = await db
    .select({ id: escapeRoom.id, live: escapeRoom.live })
    .from(escapeRoom)
    .where(playable)
    .orderBy(escapeRoom.id);
  return rows.map(({ id, live }) => ({
    id,
    title: live!.title,
    subjects: live!.subjects,
    story: live!.story,
  }));
}

/** For suggestions: the rooms, with the sections of the school book their puzzles are about. */
export async function escapeRoomSections(db: Db) {
  const rows = await db
    .select({ id: escapeRoom.id, live: escapeRoom.live })
    .from(escapeRoom)
    .where(playable)
    .orderBy(escapeRoom.id);
  return rows.map(({ id, live }) => ({
    ...{ id, title: live!.title },
    sections: live!.puzzles.flatMap((p) => p.section ?? []),
  }));
}

/** Rooms this player has already escaped from. */
export async function wonRooms(db: Db, userId: string) {
  const rows = await db
    .selectDistinct({ id: escapeRun.roomId })
    .from(escapePlayer)
    .innerJoin(escapeRun, eq(escapeRun.id, escapePlayer.runId))
    .where(and(eq(escapePlayer.userId, userId), eq(escapeRun.won, true)));
  return new Set(rows.map((r) => r.id));
}

export async function myEscapes(db: Db, userId: string) {
  const rows = await db
    .select({ run: escapeRun, live: escapeRoom.live, solved: escapePlayer.solved })
    .from(escapePlayer)
    .innerJoin(escapeRun, eq(escapeRun.id, escapePlayer.runId))
    .innerJoin(escapeRoom, eq(escapeRoom.id, escapeRun.roomId))
    .where(eq(escapePlayer.userId, userId))
    .orderBy(desc(escapeRun.finishedAt))
    .limit(10);
  return rows.map(({ run, live, solved }) => ({
    id: run.id,
    title: live!.title,
    won: run.won,
    ms: run.ms,
    team: run.team,
    solved,
    finishedAt: run.finishedAt,
  }));
}

// ---- called by the game server ----

export const openInput = z.object({ room: z.string().min(1).max(40) });
/** The whole room, with its answers. */
export async function openEscape(db: Db, id: string) {
  const [r] = await db
    .select({ live: escapeRoom.live })
    .from(escapeRoom)
    .where(and(eq(escapeRoom.id, id), playable));
  return r ? buildRoom(id, r.live!) : null;
}

const ms = z.number().int().min(0).max(3_600_000);
const count = z.number().int().min(0).max(1000);
export const runInput = z.object({
  id: z.uuid(),
  room: z.string().min(1).max(40),
  won: z.boolean(),
  ms,
  hints: count,
  wrong: count,
  players: z
    .array(
      z.object({
        id: z.string().min(1),
        shared: count,
        solved: z.array(z.object({ puzzle: z.string().max(40), ms })).max(20),
      }),
    )
    .min(1)
    .max(20), // whoever took part, also those who left
});

/** Stores a finished run exactly once. A puzzle counts for the one who solved it, the first time they play the room: at the end everyone sees the solutions. */
export async function storeRun(db: Db, r: z.infer<typeof runInput>, now = new Date()) {
  const room = await openEscape(db, r.room);
  const sections = new Map(room?.puzzles.map((p) => [p.id, p.section]));
  const refs = [...new Set([...sections.values()].filter((x) => x !== undefined))];
  const objectives = new Map(
    await Promise.all(refs.map(async (s) => [s, await objectiveIdsForSectionRef(db, s)] as const)),
  );
  await db.transaction(async (tx) => {
    const fresh = await tx
      .insert(escapeRun)
      .values({
        ...{ id: r.id, roomId: r.room, won: r.won, ms: r.ms, hints: r.hints, wrong: r.wrong },
        team: r.players.length,
        finishedAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: escapeRun.id });
    if (!fresh.length) return;
    // Someone who erased their account during the game is not in the directory: store nothing about them.
    const users = await schoolClassOf(
      tx as unknown as Db,
      r.players.map((p) => p.id),
    );
    const players = r.players.filter((p) => users.has(p.id));
    if (!players.length) return;
    const before = await tx
      .select({ userId: escapePlayer.userId })
      .from(escapePlayer)
      .innerJoin(escapeRun, eq(escapeRun.id, escapePlayer.runId))
      .where(
        and(
          eq(escapeRun.roomId, r.room),
          inArray(
            escapePlayer.userId,
            players.map((p) => p.id),
          ),
        ),
      );
    await tx.insert(escapePlayer).values(
      players.map((p) => ({
        ...{ runId: r.id, userId: p.id, solved: p.solved.length, shared: p.shared },
      })),
    );
    for (const p of players)
      if (!before.some((b) => b.userId === p.id))
        for (const s of p.solved) {
          const ids = objectives.get(sections.get(s.puzzle) ?? '') ?? [];
          if (ids.length)
            await emit(tx, {
              type: 'escape_solved',
              version: 1,
              payload: {
                ...{ user_id: p.id, objective_ids: ids, duration_ms: s.ms },
                ...{ correct: true, client: 'web' },
              },
            });
        }
  });
}

// ---- CMS ----

const bad = (error: unknown): Result<never> => ({ ok: false, status: 400, error });
const problems = (e: z.ZodError) => e.issues.map((i) => ({ path: i.path, message: i.message }));
const notFound: Result<never> = { ok: false, status: 404, error: 'not found' };

export async function listRooms(db: Db) {
  const rows = await db
    .select()
    .from(escapeRoom)
    .orderBy(desc(escapeRoom.updatedAt), escapeRoom.id);
  return rows.map(({ id, draft, live, status, updatedAt }) => ({
    ...{ id, status, updatedAt, title: draft.title, subjects: draft.subjects },
    playable: !!live && status !== 'archived',
  }));
}

export async function getRoom(db: Db, id: string): Promise<Result<typeof escapeRoom.$inferSelect>> {
  const [value] = await db.select().from(escapeRoom).where(eq(escapeRoom.id, id));
  return value ? { ok: true, value } : notFound;
}

/** Creates (no id) or edits a room. Players keep the published copy until someone publishes again. */
export async function saveRoom(db: Db, id: string | null, raw: unknown, userId: string) {
  const p = escapeWork.safeParse(raw);
  if (!p.success) return bad(problems(p.error));
  const set = { draft: p.data, status: 'draft', editedBy: userId, updatedAt: new Date() };
  if (!id)
    id = `r-${crypto.randomUUID().slice(0, 8)}`; // sorts after the first rooms
  else {
    const old = await getRoom(db, id);
    if (!old.ok) return old;
    if (old.value.status === 'archived')
      return { ok: false, status: 409, error: 'archived' } as Result<never>;
  }
  await db
    .insert(escapeRoom)
    .values({ id, ...set })
    .onConflictDoUpdate({ target: escapeRoom.id, set });
  return getRoom(db, id);
}

const NEXT: Record<string, string[]> = {
  draft: ['review', 'archived'],
  review: ['draft', 'published', 'archived'],
  published: ['archived'],
  archived: [],
};
const moveInput = z.object({ to: z.enum(['draft', 'review', 'published', 'archived']) });
export async function moveRoom(db: Db, id: string, raw: unknown, userId: string) {
  const p = moveInput.safeParse(raw);
  if (!p.success) return bad(problems(p.error));
  const { to } = p.data;
  const old = await getRoom(db, id);
  if (!old.ok) return old;
  const { status, draft, editedBy } = old.value;
  if (!NEXT[status].includes(to))
    return { ok: false, status: 409, error: `cannot go from ${status} to ${to}` } as Result<never>;
  if (to === 'published' && editedBy === userId)
    return { ok: false, status: 403, error: 'editor cannot approve own room' } as Result<never>;
  const done = to === 'review' || to === 'published' ? escapeDraft.safeParse(draft) : null;
  if (done && !done.success) return bad(problems(done.error));
  const moved = await db
    .update(escapeRoom)
    .set({ status: to, updatedAt: new Date(), ...(to === 'published' ? { live: done!.data } : {}) })
    // someone may have saved a new draft since it was read
    .where(and(eq(escapeRoom.id, id), eq(escapeRoom.updatedAt, old.value.updatedAt)))
    .returning({ id: escapeRoom.id });
  if (!moved.length) return { ok: false, status: 409, error: 'changed meanwhile' } as Result<never>;
  return getRoom(db, id);
}
