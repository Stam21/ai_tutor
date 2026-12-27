// "Try this too": a battle, an escape room and a pack that fit what the student does not know yet.
import { and, eq, inArray } from 'drizzle-orm';
import { objectiveIdsByExercise } from '../content/public';
import { objectiveIdsForSectionRef, subjectObjectivesInOrder } from '../curriculum/curriculum';
import type { Db } from '../db';
import { escapeRoomSections, wonRooms } from '../games/escape';
import { battleOptions } from '../games/games';
import { birthDateOf } from '../identity/directory';
import { ageOn } from '../identity/profile';
import { packsFor } from '../marketplace/shop';
import { lastSubject } from '../practice/practice';
import { MASTERED } from '../progress/next';
import { mastery } from '../progress/schema';
import { inTest } from './experiment';

/** The subject practised last, and its weakest chapter among those the student has tried. */
async function focus(db: Db, userId: string) {
  const slug = await lastSubject(db, userId);
  if (!slug) return null;
  const objectives = await subjectObjectivesInOrder(db, slug);
  const ids = objectives.map((o) => o.id);
  const rows = ids.length
    ? await db
        .select()
        .from(mastery)
        .where(and(eq(mastery.userId, userId), inArray(mastery.objectiveId, ids)))
    : [];
  const known = new Map(rows.map((r) => [r.objectiveId, r.pKnown]));
  let weakest: { id: number; p: number } | undefined;
  for (const id of new Set(objectives.map((o) => o.chapterId))) {
    const ps = objectives.flatMap((o) => (o.chapterId === id ? (known.get(o.id) ?? []) : []));
    if (!ps.length) continue;
    const p = ps.reduce((a, b) => a + b) / ps.length;
    if (p < MASTERED && (!weakest || p < weakest.p)) weakest = { id, p };
  }
  return {
    slug,
    chapterId: weakest?.id,
    all: new Set(ids),
    weak: new Set(objectives.flatMap((o) => (o.chapterId === weakest?.id ? [o.id] : []))),
  };
}

/** One point for something in the subject, many for something in the weakest chapter. */
const score = (objectives: number[], f: { all: Set<number>; weak: Set<number> }) =>
  objectives.reduce((n, o) => n + (f.weak.has(o) ? 10 : f.all.has(o) ? 1 : 0), 0);
const best = <T extends { score: number }>(list: T[]) =>
  list.filter((x) => x.score > 0).sort((a, b) => b.score - a.score)[0];

type Suggestions = {
  battle?: { slug: string; subject: string; chapter: { id: number; title: string } | null };
  room?: { id: string; title: string };
  product?: { id: number; title: string };
};

export async function suggestions(db: Db, userId: string): Promise<Suggestions> {
  const f = await focus(db, userId);
  if (!f || !inTest('suggestions', userId)) return {};

  const option = (await battleOptions(db)).find((o) => o.slug === f.slug);
  const chapter = option?.chapters.find((c) => c.id === f.chapterId);

  const won = await wonRooms(db, userId);
  const rooms = (await escapeRoomSections(db)).filter((r) => !won.has(r.id));
  const room = best(
    await Promise.all(
      rooms.map(async ({ sections, ...r }) => ({
        ...r,
        score: score(
          (await Promise.all(sections.map((s) => objectiveIdsForSectionRef(db, s)))).flat(),
          f,
        ),
      })),
    ),
  );

  // Nothing that costs money is put in front of someone under 18.
  const born = await birthDateOf(db, userId);
  const packs = born && ageOn(born) >= 18 ? await packsFor(db, userId, f.slug) : [];
  const covered = await objectiveIdsByExercise(
    db,
    packs.flatMap((p) => p.exercises),
  );
  const pack = best(
    packs.map(({ exercises, ...p }) => ({
      ...p,
      score: score(
        exercises.flatMap((e) => covered.get(e) ?? []),
        f,
      ),
    })),
  );
  return {
    ...(option && { battle: { slug: f.slug, subject: option.name, chapter: chapter ?? null } }),
    ...(room && { room: { id: room.id, title: room.title } }),
    ...(pack && { product: { id: pack.id, title: pack.title } }),
  };
}
