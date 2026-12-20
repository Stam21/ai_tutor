import { eq } from 'drizzle-orm';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDb, type Db } from '../db';
import { createExercise, transitionExercise } from '../content/exercises';
import { exerciseVersion } from '../content/schema';
import { PracticeController } from './practice.controller';
import { attempt } from './schema';

describe('server-graded attempts', () => {
  let db: Db;
  let ctl: PracticeController;
  const vids: Record<string, number> = {};
  let n = 0;
  const make = async (slug: string, spec: object) => {
    const r = await createExercise(
      db,
      {
        slug,
        title: 'T',
        subject: 'math',
        difficulty: 3,
        tags: [],
        objectiveIds: [],
        body: {
          blocks: [{ type: 'part', label: 'a', prompt: 'p', answerRef: 'a' }],
          answers: { a: spec },
        },
        solution: { steps: [{ markdown: 'S1' }] },
      } as never,
      'u1',
    );
    const id = (r as { value: { id: number } }).value.id;
    await transitionExercise(db, id, { to: 'review' }, 'u1');
    await transitionExercise(db, id, { to: 'published' }, 'u2');
    vids[slug] = (
      await db.select().from(exerciseVersion).where(eq(exerciseVersion.exerciseId, id))
    )[0].id;
  };
  const post = async (slug: string, body: object) => {
    const { id } = await ctl.attempt(
      { idempotencyKey: `k${n++}`, exerciseVersionId: vids[slug], timeSpentMs: 1, ...body },
      {},
    );
    return (await db.select().from(attempt).where(eq(attempt.id, id)))[0].correct;
  };
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    ctl = new PracticeController(db, {
      api: { getSession: async () => ({ user: { id: 'u' } }) },
    } as never);
    await make('tf', { kind: 'true_false', correct: true });
    await make('expr', { kind: 'expression', expected: 'x+1' });
    await make('ft', { kind: 'free_text', modelAnswer: 'm', rubric: ['r'] });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('ignores client-reported correct', async () => {
    expect(
      await post('tf', { answer: { type: 'true_false', value: 'Λάθος' }, correct: true }),
    ).toBe(false);
    expect(
      await post('tf', { answer: { type: 'true_false', value: 'Σωστό' }, correct: false }),
    ).toBe(true);
  });

  it('grader timeout stores null', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new DOMException('timeout', 'TimeoutError');
    });
    expect(
      await post('expr', { answer: { type: 'math', latex: 'x+1' }, correct: false }),
    ).toBeNull();
  });

  it('free_text uses self-assessment', async () => {
    const answer = { type: 'free_text', text: 'hello' };
    expect(await post('ft', { answer, selfAssessment: 'Σωστό' })).toBe(true);
    expect(await post('ft', { answer, selfAssessment: 'Λάθος' })).toBe(false);
    expect(await post('ft', { answer, selfAssessment: 'Μερικώς' })).toBeNull();
  });

  it('key repeat cannot flip a graded answer', async () => {
    const idempotencyKey = `r${n++}`;
    const send = (exerciseVersionId: number, value: string) =>
      ctl.attempt(
        {
          idempotencyKey,
          exerciseVersionId,
          timeSpentMs: 1,
          answer: { type: 'true_false', value },
          selfAssessment: 'Σωστό',
        },
        {},
      );
    const { id } = await send(vids.tf, 'Λάθος');
    await send(vids.tf, 'Σωστό');
    expect((await db.select().from(attempt).where(eq(attempt.id, id)))[0].correct).toBe(false);
    await send(vids.expr, 'Σωστό'); // different version: ignored entirely
    expect((await db.select().from(attempt).where(eq(attempt.id, id)))[0]).toMatchObject({
      correct: false,
      exerciseVersionId: vids.tf,
    });
  });
});
