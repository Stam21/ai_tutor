import { count, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../db';
import { createExercise, transitionExercise } from '../content/exercises';
import { getPublished } from '../content/public';
import { exerciseObjective, exerciseVersion } from '../content/schema';
import { outbox } from '../events/schema';
import { EventEmitter } from 'node:events';
import type { ExecutionContext } from '@nestjs/common';
import { EntitlementGuard } from '../marketplace/entitlement.guard';
import { dailyUsage } from '../marketplace/schema';
import { PracticeController } from './practice.controller';
import { reveal } from './schema';

describe('reveal', () => {
  let db: Db;
  let user = 'u1';
  let ctl: PracticeController;
  let versionId = 0;
  let exId = 0;
  let attemptId = 0;
  const call = (b: unknown) => ctl.reveal(b, {});
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    ctl = new PracticeController(db, {
      api: { getSession: async () => ({ user: { id: user } }) },
    } as never);
    const r = await createExercise(
      db,
      {
        slug: 'rv',
        title: 'T',
        subject: 'math',
        difficulty: 3,
        tags: [],
        objectiveIds: [],
        body: {
          blocks: [{ type: 'part', label: 'a', prompt: 'p', answerRef: 'a' }],
          answers: { a: { kind: 'true_false', correct: true } },
        },
        solution: { steps: [{ markdown: 'S1' }, { markdown: 'S2' }, { markdown: 'S3' }] },
      } as never,
      'u1',
    );
    exId = (r as { value: { id: number } }).value.id;
    await transitionExercise(db, exId, { to: 'review' }, 'u1');
    await transitionExercise(db, exId, { to: 'published' }, 'u2');
    versionId = (
      await db.select().from(exerciseVersion).where(eq(exerciseVersion.exerciseId, exId))
    )[0].id;
    attemptId = (
      await ctl.attempt(
        {
          idempotencyKey: 'k',
          exerciseVersionId: versionId,
          answer: { type: 'numeric', value: 1 },
          timeSpentMs: 1,
        },
        {},
      )
    ).id;
  });

  it('next_step returns steps in order, cannot skip, and writes one row each', async () => {
    expect(await call({ attemptId, level: 'next_step' })).toMatchObject({
      step: 1,
      markdown: 'S1',
    });
    await expect(call({ attemptId, level: 'next_step', step: 3 })).rejects.toMatchObject({
      status: 409,
    });
    expect(await call({ attemptId, level: 'next_step' })).toMatchObject({
      step: 2,
      markdown: 'S2',
    });
    expect(await call({ attemptId, level: 'next_step' })).toMatchObject({
      step: 3,
      markdown: 'S3',
    });
    await expect(call({ attemptId, level: 'next_step' })).rejects.toMatchObject({ status: 409 });
    expect(
      (await db.select({ c: count() }).from(reveal).where(eq(reveal.attemptId, attemptId)))[0].c,
    ).toBe(3);
  });

  it('full returns all steps and is recorded; hint is 404 when the exercise has none', async () => {
    expect(await call({ attemptId, level: 'full' })).toEqual({
      steps: [{ markdown: 'S1' }, { markdown: 'S2' }, { markdown: 'S3' }],
    });
    expect(
      (await db.select({ c: count() }).from(reveal).where(eq(reveal.attemptId, attemptId)))[0].c,
    ).toBe(4);
    await expect(call({ attemptId, level: 'hint' })).rejects.toMatchObject({ status: 404 });
  });

  it('a repeated full reveal on the same attempt counts once and writes one row', async () => {
    const attemptId = (
      await ctl.attempt(
        {
          idempotencyKey: 'k-rep',
          exerciseVersionId: versionId,
          answer: { type: 'numeric', value: 1 },
          timeSpentMs: 1,
        },
        {},
      )
    ).id;
    const guard = new EntitlementGuard(db, {
      api: { getSession: async () => ({ user: { id: 'u1' } }) },
    } as never);
    const ctx = {
      switchToHttp: () => ({
        getRequest: () => ({
          url: '/practice/reveal',
          headers: {},
          body: { attemptId, level: 'full' },
        }),
        getResponse: () => new EventEmitter(),
      }),
    } as unknown as ExecutionContext;
    for (let i = 0; i < 3; i++) {
      await guard.canActivate(ctx);
      await call({ attemptId, level: 'full' });
    }
    expect(
      (await db.select().from(dailyUsage).where(eq(dailyUsage.userId, 'u1')))[0].fullSolutions,
    ).toBe(1);
    expect(
      (await db.select({ c: count() }).from(reveal).where(eq(reveal.attemptId, attemptId)))[0].c,
    ).toBe(1);
  });

  it('other user is 403; bad body is 400', async () => {
    user = 'u2';
    await expect(call({ attemptId, level: 'full' })).rejects.toMatchObject({ status: 403 });
    user = 'u1';
    await expect(call({ attemptId, level: 'x' })).rejects.toMatchObject({ status: 400 });
  });

  it('free_text full reveal returns modelAnswer and rubric to the owner only; other kinds do not', async () => {
    const r = await createExercise(
      db,
      {
        slug: 'rv-ft',
        title: 'T',
        subject: 'math',
        difficulty: 3,
        tags: [],
        objectiveIds: [],
        body: {
          blocks: [{ type: 'part', label: 'a', prompt: 'p', answerRef: 'a' }],
          answers: { a: { kind: 'free_text', modelAnswer: 'MODEL', rubric: ['R1'] } },
        },
        solution: { steps: [{ markdown: 'S1' }], hint: 'HINT' },
      } as never,
      'u1',
    );
    const id = (r as { value: { id: number } }).value.id;
    await transitionExercise(db, id, { to: 'review' }, 'u1');
    await transitionExercise(db, id, { to: 'published' }, 'u2');
    const vid = (
      await db.select().from(exerciseVersion).where(eq(exerciseVersion.exerciseId, id))
    )[0].id;
    const aid = (
      await ctl.attempt(
        {
          idempotencyKey: 'ft',
          exerciseVersionId: vid,
          answer: { type: 'free_text', text: 'x' },
          timeSpentMs: 1,
        },
        {},
      )
    ).id;
    expect(await call({ attemptId: aid, level: 'full' })).toEqual({
      steps: [{ markdown: 'S1' }],
      modelAnswer: 'MODEL',
      rubric: ['R1'],
    });
    expect(await call({ attemptId: aid, level: 'hint' })).toEqual({ markdown: 'HINT' });
    expect(JSON.stringify(await getPublished(db, id))).not.toMatch(/MODEL|R1|HINT/);
    user = 'u2';
    await expect(call({ attemptId: aid, level: 'full' })).rejects.toMatchObject({ status: 403 });
    user = 'u1';
    // non-free-text attempt on the same exercise version: no model answer
    const nid = (
      await ctl.attempt(
        {
          idempotencyKey: 'ft2',
          exerciseVersionId: vid,
          answer: { type: 'numeric', value: 1 },
          timeSpentMs: 1,
        },
        {},
      )
    ).id;
    expect(await call({ attemptId: nid, level: 'full' })).toEqual({ steps: [{ markdown: 'S1' }] });
  });

  it('exercise GET has no solution text', async () => {
    expect(JSON.stringify(await getPublished(db, exId))).not.toMatch(/S1|solution/);
  });

  it('emits one exercise_attempted per attempt (retry-safe) and one step_revealed per next_step', async () => {
    const r = await createExercise(
      db,
      {
        slug: 'rv-ev',
        title: 'T',
        subject: 'math',
        difficulty: 3,
        tags: [],
        objectiveIds: [],
        body: {
          blocks: [{ type: 'part', label: 'a', prompt: 'p', answerRef: 'a' }],
          answers: { a: { kind: 'true_false', correct: true } },
        },
        solution: { steps: [{ markdown: 'S1' }, { markdown: 'S2' }] },
      } as never,
      'u1',
    );
    const id = (r as { value: { id: number } }).value.id;
    await transitionExercise(db, id, { to: 'review' }, 'u1');
    await transitionExercise(db, id, { to: 'published' }, 'u2');
    await db.insert(exerciseObjective).values([
      { exerciseId: id, objectiveId: 7 },
      { exerciseId: id, objectiveId: 9 },
    ]);
    const vid = (
      await db.select().from(exerciseVersion).where(eq(exerciseVersion.exerciseId, id))
    )[0].id;
    const body = {
      idempotencyKey: 'ev1',
      exerciseVersionId: vid,
      answer: { type: 'true_false', value: 'Σωστό' },
      timeSpentMs: 5,
    };
    const a = await ctl.attempt(body, {});
    await ctl.attempt(body, {});
    const attempted = (await db.select().from(outbox)).filter(
      (x) => x.type === 'exercise_attempted',
    );
    const mine = attempted.filter((x) => (x.payload as { duration_ms: number }).duration_ms === 5);
    expect(mine).toHaveLength(1);
    expect(mine[0].payload).toMatchObject({ user_id: 'u1', correct: true, exercise_id: id });
    expect((mine[0].payload as { objective_ids: number[] }).objective_ids.sort()).toEqual([7, 9]);
    const before = (await db.select().from(outbox)).filter(
      (x) => x.type === 'step_revealed',
    ).length;
    await call({ attemptId: a.id, level: 'next_step' });
    await call({ attemptId: a.id, level: 'next_step' });
    await expect(call({ attemptId: a.id, level: 'next_step' })).rejects.toMatchObject({
      status: 409,
    });
    expect((await db.select().from(outbox)).filter((x) => x.type === 'step_revealed').length).toBe(
      before + 2,
    );
  });
});
