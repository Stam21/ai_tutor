import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createDb, type Db } from '../db';
import { createExercise, transitionExercise } from '../content/exercises';
import { exerciseVersion } from '../content/schema';
import { attempt } from './schema';
import { dueReviews } from './reviews';

const D0 = Date.UTC(2026, 0, 1);
const day = (n: number) => new Date(D0 + n * 86_400_000);

describe('dueReviews', () => {
  let db: Db;
  let exId = 0;
  let v = 0;
  let n = 0;
  const add = (user: string, d: number, correct: boolean | null) =>
    db.insert(attempt).values({
      userId: user,
      exerciseVersionId: v,
      idempotencyKey: `k${n++}`,
      answer: {},
      correct,
      timeSpentMs: 1,
      createdAt: day(d),
    });
  const due = async (user: string, d: number) =>
    (await dueReviews(db, user, day(d))).map((r) => r.dueAt.getTime());

  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    const r = await createExercise(
      db,
      {
        slug: 'rev',
        title: 'T',
        subject: 'math',
        difficulty: 3,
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
    exId = (r as { value: { id: number } }).value.id;
    await transitionExercise(db, exId, { to: 'review' }, 'u1');
    await transitionExercise(db, exId, { to: 'published' }, 'u2');
    v = (await db.select().from(exerciseVersion).where(eq(exerciseVersion.exerciseId, exId)))[0].id;
  });

  it('wrong d0 -> due d1; correct d1 -> d4; wrong d4 -> d5', async () => {
    await add('a', 0, false);
    expect(await due('a', 0)).toEqual([]);
    expect(await due('a', 1)).toEqual([day(1).getTime()]);
    await add('a', 1, true);
    expect(await due('a', 3)).toEqual([]);
    expect(await due('a', 4)).toEqual([day(4).getTime()]);
    await add('a', 4, null); // ungraded: ignored
    expect(await due('a', 4)).toEqual([day(4).getTime()]);
    await add('a', 4, false);
    expect(await due('a', 5)).toEqual([day(5).getTime()]);
  });

  it('drops out after the 14-day step is answered correctly', async () => {
    await add('c', 0, false);
    await add('c', 1, true); // due d4
    await add('c', 4, true); // due d11
    await add('c', 11, true); // due d25
    expect(await due('c', 24)).toEqual([]);
    expect(await due('c', 25)).toEqual([day(25).getTime()]);
    await add('c', 25, true);
    expect(await due('c', 1000)).toEqual([]);
  });

  it("never shows another user's attempts", async () => {
    expect(await due('b', 1000)).toEqual([]);
  });
});
