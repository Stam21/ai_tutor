import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../db';
import { createExercise, transitionExercise } from '../content/exercises';
import { exerciseVersion } from '../content/schema';
import { PracticeController } from './practice.controller';

describe('bookmarks, notes, mistakes', () => {
  let db: Db;
  let user = 'a';
  let ctl: PracticeController;
  let exId = 0;
  let versionId = 0;
  let n = 0;
  const attempt = (correct: boolean) =>
    ctl.attempt(
      {
        idempotencyKey: `k${n++}`,
        exerciseVersionId: versionId,
        answer: { type: 'true_false', value: correct ? 'Σωστό' : 'Λάθος' },
        timeSpentMs: 1,
      },
      {},
    );
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    ctl = new PracticeController(db, {
      api: { getSession: async () => (user ? { user: { id: user } } : null) },
    } as never);
    const r = await createExercise(
      db,
      {
        slug: 'lib',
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
    versionId = (
      await db.select().from(exerciseVersion).where(eq(exerciseVersion.exerciseId, exId))
    )[0].id;
  });

  it('bookmark add (idempotent), list, remove; 401 anonymous', async () => {
    await ctl.addBookmark({ exerciseId: exId }, {});
    await ctl.addBookmark({ exerciseId: exId }, {});
    expect(await ctl.bookmarks({})).toEqual({ exerciseIds: [exId] });
    user = 'b';
    expect(await ctl.bookmarks({})).toEqual({ exerciseIds: [] });
    user = 'a';
    await ctl.removeBookmark(String(exId), {});
    expect(await ctl.bookmarks({})).toEqual({ exerciseIds: [] });
    await expect(ctl.addBookmark({ exerciseId: 9999 }, {})).rejects.toMatchObject({ status: 404 });
    user = '';
    await expect(ctl.bookmarks({})).rejects.toMatchObject({ status: 401 });
    user = 'a';
  });

  it('user B cannot read or change user A note', async () => {
    await ctl.putNote(String(exId), { body: 'secret' }, {});
    expect(await ctl.getNote(String(exId), {})).toMatchObject({ body: 'secret' });
    user = 'b';
    await expect(ctl.getNote(String(exId), {})).rejects.toMatchObject({ status: 404 });
    await ctl.putNote(String(exId), { body: 'mine' }, {});
    expect(await ctl.getNote(String(exId), {})).toMatchObject({ body: 'mine' });
    user = 'a';
    expect(await ctl.getNote(String(exId), {})).toMatchObject({ body: 'secret' });
  });

  it('note over the limit is 400', async () => {
    await expect(ctl.putNote(String(exId), { body: 'x'.repeat(2001) }, {})).rejects.toMatchObject({
      status: 400,
    });
    expect(await ctl.getNote(String(exId), {})).toMatchObject({ body: 'secret' });
  });

  it('exercise drops out of mistakes after a later correct attempt', async () => {
    await attempt(false);
    expect(await ctl.mistakes({})).toEqual({ exerciseIds: [exId] });
    user = 'b';
    expect(await ctl.mistakes({})).toEqual({ exerciseIds: [] });
    user = 'a';
    expect(await ctl.solved({})).toEqual({ exerciseIds: [] });
    await attempt(true);
    expect(await ctl.mistakes({})).toEqual({ exerciseIds: [] });
    expect(await ctl.solved({})).toEqual({ exerciseIds: [exId] });
    user = 'b';
    expect(await ctl.solved({})).toEqual({ exerciseIds: [] });
  });
});
