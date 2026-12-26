import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../db';
import { createExercise, transitionExercise } from '../content/exercises';
import { exerciseVersion } from '../content/schema';
import { outbox } from '../events/schema';
import { processMasteryBatch } from '../progress/mastery-worker';
import { mastery } from '../progress/schema';
import { PracticeController } from './practice.controller';
import { attempt } from './schema';

describe('multi-part grading and free-text events', () => {
  let db: Db;
  let ctl: PracticeController;
  let multi: number;
  let ft: number;
  let n = 0;
  const make = async (slug: string, body: object) => {
    const r = await createExercise(
      db,
      {
        slug,
        title: 'T',
        subject: 'math',
        difficulty: 3,
        tags: [],
        objectiveIds: [],
        body,
        solution: { steps: [{ markdown: 'S1' }] },
      } as never,
      'u1',
    );
    const id = (r as { value: { id: number } }).value.id;
    await transitionExercise(db, id, { to: 'review' }, 'u1');
    await transitionExercise(db, id, { to: 'published' }, 'u2');
    return (await db.select().from(exerciseVersion).where(eq(exerciseVersion.exerciseId, id)))[0]
      .id;
  };
  const events = async () =>
    (await db.select().from(outbox)).filter((e) => e.type === 'exercise_attempted');
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    ctl = new PracticeController(db, {
      api: { getSession: async () => ({ user: { id: 'u' } }) },
    } as never);
    multi = await make('multi', {
      blocks: [
        { type: 'part', label: 'a', prompt: 'p', answerRef: 'a' },
        { type: 'part', label: 'b', prompt: 'p', answerRef: 'b' },
      ],
      answers: {
        a: { kind: 'true_false', correct: true },
        b: { kind: 'true_false', correct: false },
      },
    });
    ft = await make('ft', {
      blocks: [{ type: 'part', label: 'a', prompt: 'p', answerRef: 'a' }],
      answers: { a: { kind: 'free_text', modelAnswer: 'm', rubric: ['r'] } },
    });
  });
  const send = async (exerciseVersionId: number, body: object) => {
    const { id } = await ctl.attempt(
      { idempotencyKey: `k${n++}`, exerciseVersionId, timeSpentMs: 1, ...body },
      {},
    );
    return (await db.select().from(attempt).where(eq(attempt.id, id)))[0].correct;
  };
  const tf = (value: string) => ({ type: 'true_false', value });

  it('multi-part: one wrong part is incorrect, all right is correct, a missing part is incorrect', async () => {
    expect(await send(multi, { answers: { a: tf('Σωστό'), b: tf('Σωστό') } })).toBe(false);
    expect(await send(multi, { answers: { a: tf('Σωστό'), b: tf('Λάθος') } })).toBe(true);
    expect(await send(multi, { answers: { a: tf('Σωστό') } })).toBe(false);
  });

  it('multi-part with a written part: decided by the self-assessment, unless another part is wrong', async () => {
    const v = await make('mixed', {
      blocks: [
        { type: 'part', label: 'a', prompt: 'p', answerRef: 'a' },
        { type: 'part', label: 'b', prompt: 'p', answerRef: 'b' },
      ],
      answers: {
        a: { kind: 'true_false', correct: true },
        b: { kind: 'free_text', modelAnswer: 'm', rubric: ['r'] },
      },
    });
    const b = { type: 'free_text', text: 'x' };
    const idempotencyKey = 'mixed-late';
    const body = { idempotencyKey, answers: { a: tf('Σωστό'), b } };
    expect(await send(v, body)).toBe(null);
    expect(await send(v, { ...body, selfAssessment: 'Σωστό' })).toBe(true);
    const wrong = { answers: { a: tf('Λάθος'), b }, selfAssessment: 'Σωστό' };
    expect(await send(v, wrong)).toBe(false);
  });

  it('free text: no event until the self-assessment, then exactly one with non-null correct; mastery counts it', async () => {
    const before = (await events()).length;
    const key = 'ft-late';
    const body = {
      idempotencyKey: key,
      exerciseVersionId: ft,
      timeSpentMs: 1,
      answer: { type: 'free_text', text: 'x' },
    };
    await ctl.attempt(body, {});
    expect(await events()).toHaveLength(before); // nothing with correct=null
    await ctl.attempt({ ...body, selfAssessment: 'Σωστό' }, {});
    await ctl.attempt({ ...body, selfAssessment: 'Σωστό' }, {}); // repeat: no second event
    const ev = (await events()).slice(before);
    expect(ev).toHaveLength(1);
    expect((ev[0].payload as { correct: boolean }).correct).toBe(true);
    // direct: assessment in the first request also emits once
    await ctl.attempt({ ...body, idempotencyKey: 'ft-now', selfAssessment: 'Λάθος' }, {});
    expect((await events()).slice(before)).toHaveLength(2);
    await db.insert(outbox).values({
      type: 'exercise_attempted',
      version: 1,
      payload: { ...(ev[0].payload as object), objective_ids: [42], user_id: 'm1' },
    });
    await processMasteryBatch(db);
    expect(
      (await db.select().from(mastery)).some((m) => m.userId === 'm1' && m.attempts === 1),
    ).toBe(true);
  });
});
