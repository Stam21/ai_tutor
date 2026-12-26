import { NotFoundException } from '@nestjs/common';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../db';
import { PracticeController } from '../practice/practice.controller';
import { attempt } from '../practice/schema';
import { createExercise, transitionExercise, updateExercise } from './exercises';
import {
  getPublished,
  listPublished,
  pickBattleQuestions,
  publicQuery,
  publishedForSubject,
  searchPublished,
  searchQuery,
} from './public';
import { PublicContentController } from './public.controller';

const tf = { a: { kind: 'true_false', correct: true } };
const input = (slug: string, o: object = {}) => ({
  slug,
  title: `Ερώτηση ${slug}`,
  subject: 'math',
  difficulty: 3,
  tags: ['battle_eligible'],
  objectiveIds: [],
  body: { blocks: [{ type: 'part', label: 'a', prompt: 'p', answerRef: 'a' }], answers: tf },
  solution: { steps: [{ markdown: 's' }] },
  ...o,
});

describe('battle question pool', () => {
  let db: Db;
  let user: string | null = 'u';
  const auth = { api: { getSession: async () => (user ? { user: { id: user } } : null) } };
  const res = { setHeader: () => {} } as never;
  const publish = async (slug: string, o: object = {}) => {
    const r = await createExercise(db, input(slug, o), 'u1');
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    const id = (r.value as { id: number }).id;
    await transitionExercise(db, id, { to: 'review' }, 'u1');
    expect((await transitionExercise(db, id, { to: 'published' }, 'u2')).ok).toBe(true);
    return id;
  };
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
  });

  it('is hidden everywhere until the student has met the question in a battle', async () => {
    const id = await publish('hidden');
    const [q] = await pickBattleQuestions(db, { subject: 'math', difficulty: 3, seen: [], n: 1 });
    expect(q.exerciseId).toBe(id);
    expect((await listPublished(db, publicQuery.parse({}))).total).toBe(0);
    expect((await searchPublished(db, searchQuery.parse({ q: 'hidden' }))).items).toEqual([]);
    expect(await publishedForSubject(db, 'math')).toEqual([]);
    expect(await getPublished(db, id)).toBeNull();

    const pub = new PublicContentController(db, auth as never);
    const practice = new PracticeController(db, auth as never);
    const answers = { a: { type: 'true_false', value: 'Σωστό' } };
    const check = () => practice.check({ exerciseId: id, answers }, {});
    const store = () =>
      practice.attempt(
        { idempotencyKey: 'x', exerciseVersionId: q.versionId, answer: answers.a, timeSpentMs: 1 },
        {},
      );
    await expect(pub.get(id, res, {})).rejects.toBeInstanceOf(NotFoundException);
    await expect(check()).rejects.toBeInstanceOf(NotFoundException);
    // storing an attempt must not be a way in: attempts unlock the solution
    await expect(store()).rejects.toBeInstanceOf(NotFoundException);
    await expect(practice.addBookmark({ exerciseId: id }, {})).rejects.toBeInstanceOf(
      NotFoundException,
    );

    await db.insert(attempt).values({
      userId: 'u',
      exerciseVersionId: q.versionId,
      idempotencyKey: 'battle:1:0',
      answer: answers.a,
      timeSpentMs: 1,
    });
    expect((await pub.get(id, res, {})).id).toBe(id);
    expect(await check()).toEqual({ results: { a: true } });
    await store();
    user = 'someone-else';
    await expect(pub.get(id, res, {})).rejects.toBeInstanceOf(NotFoundException);
    user = null;
    await expect(pub.get(id, res, {})).rejects.toBeInstanceOf(NotFoundException);
    user = 'u';
  });

  it('rejects unsuitable exercises on create, on tagging and on publish', async () => {
    const two = {
      blocks: ['a', 'b'].map((r) => ({ type: 'part', label: r, prompt: 'p', answerRef: r })),
      answers: { ...tf, b: tf.a },
    };
    const slow = {
      blocks: input('x').body.blocks,
      answers: { a: { kind: 'expression', expected: 'x' } },
    };
    for (const body of [two, slow])
      expect(await createExercise(db, input('bad', { body }), 'u1')).toMatchObject({
        ok: false,
        status: 400,
        error: { fieldErrors: { tags: [expect.any(String)] } },
      });
    const r = await createExercise(db, input('later', { body: slow, tags: [] }), 'u1');
    const id = r.ok ? (r.value as { id: number }).id : -1;
    expect(await updateExercise(db, id, { tags: ['battle_eligible'] }, 'u1')).toMatchObject({
      status: 400,
    });
    expect((await updateExercise(db, id, { tags: ['other'] }, 'u1')).ok).toBe(true);
  });

  it('picks near the asked difficulty and repeats questions only when it must, oldest first', async () => {
    const easy = await publish('p-easy', { subject: 'physics', difficulty: 1 });
    const mid = await publish('p-mid', { subject: 'physics', difficulty: 3 });
    const hard = await publish('p-hard', { subject: 'physics', difficulty: 5 });
    const pick = async (n: number, difficulty: number, seen: number[] = []) =>
      (await pickBattleQuestions(db, { subject: 'physics', difficulty, seen, n })).map(
        (q) => q.exerciseId,
      );
    expect(await pick(1, 5)).toEqual([hard]);
    expect(await pick(2, 2, [mid])).toEqual([easy, hard]);
    expect(await pick(2, 5, [hard, mid])).toEqual([easy, mid]); // mid was met longer ago than hard
    expect(
      await pickBattleQuestions(db, {
        subject: 'physics',
        objectiveIds: [999],
        difficulty: 3,
        seen: [],
        n: 7,
      }),
    ).toEqual([]);
  });
});
