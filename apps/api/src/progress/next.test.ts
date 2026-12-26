import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createDb, type Db } from '../db';
import { createExercise, transitionExercise } from '../content/exercises';
import { exerciseVersion } from '../content/schema';
import * as c from '../curriculum/schema';
import { attempt } from '../practice/schema';
import { NextController } from './next.controller';
import { nextExercise } from './next';
import { itemRating, mastery } from './schema';

let db: Db;
let subjectId = 0;
let A = 0,
  B = 0,
  C = 0,
  D = 0;
const ex: Record<string, number> = {};

async function publish(slug: string, difficulty: number, objectiveIds: number[]) {
  const r = await createExercise(
    db,
    {
      slug,
      title: slug,
      subject: 'math',
      difficulty,
      tags: [],
      objectiveIds,
      body: {
        blocks: [{ type: 'part', label: 'a', prompt: 'p', answerRef: 'a' }],
        answers: { a: { kind: 'true_false', correct: true } },
      },
      solution: { steps: [{ markdown: 'S1' }] },
    } as never,
    'u1',
  );
  const id = (r as { value: { id: number } }).value.id;
  await transitionExercise(db, id, { to: 'review' }, 'u1');
  await transitionExercise(db, id, { to: 'published' }, 'u2');
  ex[slug] = id;
}
const setP = (user: string, o: number, p: number) =>
  db.insert(mastery).values({ userId: user, objectiveId: o, pKnown: p });

beforeAll(async () => {
  db = await createDb({ pgliteDir: 'memory://' });
  await db.insert(c.schoolType).values({ id: 'GEL', name: 'ΓΕΛ' });
  const [cl] = await db
    .insert(c.schoolClass)
    .values({ schoolTypeId: 'GEL', code: 'C', name: 'Γ' })
    .returning();
  const [sub] = await db
    .insert(c.subject)
    .values({ classId: cl.id, slug: 'math', name: 'M' })
    .returning();
  subjectId = sub.id;
  const [bk] = await db.insert(c.book).values({ subjectId: sub.id, title: 'b' }).returning();
  const chs = await db
    .insert(c.chapter)
    .values([
      { bookId: bk.id, title: '1', position: 1 },
      { bookId: bk.id, title: '2', position: 2 },
    ])
    .returning();
  const se = await db
    .insert(c.section)
    .values(chs.map((h) => ({ chapterId: h.id, title: 's' })))
    .returning();
  const tp = await db
    .insert(c.topic)
    .values(se.map((s) => ({ sectionId: s.id, title: 't' })))
    .returning();
  const o = await db
    .insert(c.learningObjective)
    .values([
      { topicId: tp[0].id, description: 'A' },
      { topicId: tp[0].id, description: 'B' },
      { topicId: tp[0].id, description: 'C' },
      { topicId: tp[1].id, description: 'D' },
    ])
    .returning();
  [A, B, C, D] = o.map((x) => x.id);
  await db.insert(c.objectivePrerequisite).values([
    { objectiveId: B, prerequisiteId: A },
    { objectiveId: C, prerequisiteId: B },
  ]);
  await publish('a-hard', 5, [A]);
  await publish('a-easy', 2, [A]);
  await publish('b2', 2, [B]);
  await publish('b3', 3, [B]);
  await publish('b5', 5, [B]);
  await publish('c1', 1, [C]);
  await publish('d1', 1, [D]);
});

describe('nextExercise', () => {
  it('no data: easiest exercise of the first chapter (c1, difficulty 1; d1 is in chapter 2)', async () => {
    const n = await nextExercise(db, 'new', 'math');
    expect(n).toMatchObject({ reason: 'weak_objective', exercise: { id: ex.c1 } });
  });

  it('skips objectives with unmastered prerequisites, picks the one whose prerequisites are mastered', async () => {
    await setP('u', A, 0.9);
    await setP('u', D, 0.9);
    await setP('u', B, 0.3);
    await setP('u', C, 0.3); // prerequisite B unmastered: c1 (the easiest) must never be picked
    const n = await nextExercise(db, 'u', 'math');
    expect(n).toMatchObject({ reason: 'weak_objective', objectiveId: B });
    expect(n!.exercise.id).not.toBe(ex.c1);
  });

  it('picks the exercise whose predicted success is closest to 0.7', async () => {
    // p=0.3 -> student ~1354; difficulty 2 (item 1300) predicts ~0.58, 3 ~0.30, 5 ~0.07
    expect((await nextExercise(db, 'u', 'math'))!.exercise.id).toBe(ex.b2);
    // a calibrated rating (n >= 10) overrides author difficulty: b3 at elo 1200 predicts ~0.71
    await db.insert(itemRating).values({ exerciseId: ex.b3, elo: 1200, n: 10 });
    expect((await nextExercise(db, 'u', 'math'))!.exercise.id).toBe(ex.b3);
  });

  it('returns a due review first, with reason review', async () => {
    const [v] = await db
      .select()
      .from(exerciseVersion)
      .where(eq(exerciseVersion.exerciseId, ex.b5));
    await db.insert(attempt).values({
      userId: 'u',
      exerciseVersionId: v.id,
      idempotencyKey: 'k',
      answer: {},
      correct: false,
      timeSpentMs: 1,
      createdAt: new Date(Date.now() - 2 * 86_400_000),
    });
    expect(await nextExercise(db, 'u', 'math')).toMatchObject({
      reason: 'review',
      exercise: { id: ex.b5 },
    });
  });
});

describe('GET /progress/next controller', () => {
  const ctl = () =>
    new NextController(db, { api: { getSession: async () => ({ user: { id: 'new' } }) } } as never);
  it('takes the numeric subject id', async () => {
    expect(await ctl().next({ subject: String(subjectId) }, {})).toMatchObject({
      exercise: { id: ex.c1 },
    });
  });
  it('without a subject uses the one practised last; 404 before the first attempt', async () => {
    const as = (id: string) =>
      new NextController(db, { api: { getSession: async () => ({ user: { id } }) } } as never);
    await expect(as('nobody').next({}, {})).rejects.toThrow('No practice yet');
    const [v] = await db
      .select()
      .from(exerciseVersion)
      .where(eq(exerciseVersion.exerciseId, ex.c1));
    await db.insert(attempt).values({
      userId: 'home',
      exerciseVersionId: v.id,
      idempotencyKey: 'home-1',
      answer: {},
      correct: false,
      timeSpentMs: 1,
    });
    expect(await as('home').next({}, {})).toMatchObject({ subject: 'math', exercise: {} });
  });
  it('404 for an unknown id', async () => {
    await expect(ctl().next({ subject: '99999' }, {})).rejects.toThrow('Unknown subject');
  });
});

describe('mastery data but no linked exercises, and exclude', () => {
  it('falls back instead of returning null; exclude skips the given id when another exists', async () => {
    const mk = async (slug: string, d: number) => {
      const r = await createExercise(
        db,
        {
          slug,
          title: slug,
          subject: 'chem',
          difficulty: d,
          tags: [],
          objectiveIds: [],
          body: {
            blocks: [{ type: 'part', label: 'a', prompt: 'p', answerRef: 'a' }],
            answers: { a: { kind: 'true_false', correct: true } },
          },
          solution: { steps: [{ markdown: 'S1' }] },
        } as never,
        'u1',
      );
      const id = (r as { value: { id: number } }).value.id;
      await transitionExercise(db, id, { to: 'review' }, 'u1');
      await transitionExercise(db, id, { to: 'published' }, 'u2');
      return id;
    };
    const e1 = await mk('chem1', 1);
    const e2 = await mk('chem2', 2);
    expect(await nextExercise(db, 'x', 'chem', new Date(), e1)).toMatchObject({
      exercise: { id: e2 },
    });
    // a subject with objectives, mastery data, and no exercise linked to any objective
    const [cl] = await db.select().from(c.schoolClass);
    const [sb] = await db
      .insert(c.subject)
      .values({ classId: cl.id, slug: 'chem', name: 'C' })
      .returning();
    const [bk] = await db.insert(c.book).values({ subjectId: sb.id, title: 'b' }).returning();
    const [ch] = await db
      .insert(c.chapter)
      .values({ bookId: bk.id, title: '1', position: 1 })
      .returning();
    const [se] = await db.insert(c.section).values({ chapterId: ch.id, title: 's' }).returning();
    const [tp] = await db.insert(c.topic).values({ sectionId: se.id, title: 't' }).returning();
    const [ob] = await db
      .insert(c.learningObjective)
      .values({ topicId: tp.id, description: 'X' })
      .returning();
    await setP('mx', ob.id, 0.5);
    expect(await nextExercise(db, 'mx', 'chem')).toMatchObject({ exercise: { id: e1 } });
    expect(
      await ctlFor('mx')
        .next({ subject: String(subjectId), exclude: 'abc' }, {})
        .catch((e) => e.getStatus()),
    ).toBe(400);
  });
});

const ctlFor = (id: string) =>
  new NextController(db, { api: { getSession: async () => ({ user: { id } }) } } as never);

describe('nextExercise without objective links', () => {
  it('falls back to the easiest unsolved published exercise (reason start)', async () => {
    const d2 = await createExercise(
      db,
      {
        slug: 'free2',
        title: 'free2',
        subject: 'phys',
        difficulty: 2,
        tags: [],
        objectiveIds: [],
        body: {
          blocks: [{ type: 'part', label: 'a', prompt: 'p', answerRef: 'a' }],
          answers: { a: { kind: 'true_false', correct: true } },
        },
        solution: { steps: [{ markdown: 'S1' }] },
      } as never,
      'u1',
    );
    const id = (d2 as { value: { id: number } }).value.id;
    await transitionExercise(db, id, { to: 'review' }, 'u1');
    await transitionExercise(db, id, { to: 'published' }, 'u2');
    expect(await nextExercise(db, 'x', 'phys')).toMatchObject({
      reason: 'start',
      exercise: { id },
    });
  });
});
