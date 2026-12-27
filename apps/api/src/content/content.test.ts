import { ForbiddenException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../db';
import { AuthorGuard } from '../identity/author.guard';
import { WriterGuard } from './writer.guard';
import { ExercisesController } from './exercises.controller';
import {
  addComment,
  createExercise,
  listComments,
  transitionExercise,
  getExercise,
  listExercises,
  updateExercise,
} from './exercises';
import { exerciseVersion } from './schema';

const body = (md = 'x') => ({
  blocks: [
    { type: 'text', markdown: md },
    { type: 'part', label: 'a', prompt: 'p', answerRef: 'a' },
  ],
  answers: { a: { kind: 'true_false', correct: true } },
});
const input = (o: object = {}) => ({
  slug: 'ex-1',
  title: 'T',
  subject: 'math',
  difficulty: 3,
  tags: ['t'],
  objectiveIds: [],
  body: body(),
  solution: { steps: [{ markdown: 's' }] },
  ...o,
});

describe('exercises', () => {
  const publish = async (id: number) => {
    await transitionExercise(db, id, { to: 'review' }, 'u1');
    return transitionExercise(db, id, { to: 'published' }, 'u2');
  };

  let db: Db;
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
  });

  it('rejects invalid body and answer spec with field errors', async () => {
    const r = await createExercise(
      db,
      input({ body: { blocks: [], answers: { a: { kind: 'mcq' } } } }),
      'u1',
    );
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.status).toBe(400);
      expect(JSON.stringify(r.error)).toContain('body');
    }
    const d = await createExercise(db, input({ difficulty: 9 }), 'u1');
    expect(d.ok).toBe(false);
  });

  it('editing a published exercise adds a draft version and leaves the published row unchanged', async () => {
    const c = await createExercise(db, input(), 'u1');
    expect(c.ok).toBe(true);
    const id = (c as { value: { id: number } }).value.id;
    await publish(id);
    const [pub] = await db.select().from(exerciseVersion).where(eq(exerciseVersion.exerciseId, id));
    expect(pub.publishedAt).not.toBeNull();
    await updateExercise(db, id, { tags: ['u'] }, 'u1');
    await transitionExercise(db, id, { to: 'published' }, 'u2'); // invalid now; must not touch the row
    const [again] = await db.select().from(exerciseVersion).where(eq(exerciseVersion.id, pub.id));
    expect(again).toEqual(pub);

    await updateExercise(db, id, { body: body('edited') }, 'u1');
    const ex = (await getExercise(db, id))!;
    expect(ex.versions).toHaveLength(2);
    expect(ex.versions[0].publishedAt).toBeNull();
    expect(ex.currentVersionId).toBe(pub.id);
    const [after] = await db.select().from(exerciseVersion).where(eq(exerciseVersion.id, pub.id));
    expect(after).toEqual(pub);

    await updateExercise(db, id, { body: body('edited again') }, 'u1'); // draft edited in place
    expect((await getExercise(db, id))!.versions).toHaveLength(2);
  });

  it('review workflow: creator cannot approve, invalid transitions rejected', async () => {
    const c = await createExercise(db, input({ slug: 'wf' }), 'u1');
    const id = (c as { value: { id: number } }).value.id;
    expect(await transitionExercise(db, id, { to: 'published' }, 'u2')).toMatchObject({
      ok: false,
      status: 409,
    });
    await transitionExercise(db, id, { to: 'review' }, 'u1');
    expect(await transitionExercise(db, id, { to: 'published' }, 'u1')).toMatchObject({
      ok: false,
      status: 403,
    });
    expect(await transitionExercise(db, id, { to: 'published' }, 'u2')).toMatchObject({ ok: true });
    expect(await transitionExercise(db, id, { to: 'draft' }, 'u2')).toMatchObject({
      ok: false,
      status: 409,
    });
    expect(await transitionExercise(db, id, { to: 'archived' }, 'u2')).toMatchObject({ ok: true });
  });

  it('editor of a draft becomes its creator and cannot approve their own edit', async () => {
    const c = await createExercise(db, input({ slug: 'wf-edit' }), 'u1');
    const id = (c as { value: { id: number } }).value.id;
    await updateExercise(db, id, { body: body('by u2') }, 'u2');
    await transitionExercise(db, id, { to: 'review' }, 'u2');
    expect(await transitionExercise(db, id, { to: 'published' }, 'u2')).toMatchObject({
      ok: false,
      status: 403,
    });
    expect(await transitionExercise(db, id, { to: 'published' }, 'u1')).toMatchObject({ ok: true });
  });

  it('lists comments in creation order per version', async () => {
    const c = await createExercise(db, input({ slug: 'cm' }), 'u1');
    const ex = (c as { value: { id: number; versions: { id: number }[] } }).value;
    const v = ex.versions[0].id;
    await addComment(db, ex.id, v, { text: 'first' }, 'u1');
    await addComment(db, ex.id, v, { text: 'second' }, 'u2');
    const r = await listComments(db, ex.id, v);
    expect((r as { value: { text: string }[] }).value.map((x) => x.text)).toEqual([
      'first',
      'second',
    ]);
    expect(await addComment(db, ex.id, v, { text: ' ' }, 'u1')).toMatchObject({ status: 400 });
  });

  it('lists with filters', async () => {
    await createExercise(db, input({ slug: 'ex-2', subject: 'physics', tags: ['q'] }), 'u1');
    const r = await listExercises(db, { subject: 'physics', tag: 'q' });
    expect(r.ok && (r.value as unknown[]).length).toBe(1);
  });
});

describe('author guard', () => {
  const ctx = {
    switchToHttp: () => ({ getRequest: () => ({ headers: {} }) }),
  } as never;
  const guard = (role: string) =>
    new AuthorGuard({ api: { getSession: async () => ({ user: { role } }) } } as never);

  it('403s students, admits author and admin', async () => {
    await expect(guard('student').canActivate(ctx)).rejects.toBeInstanceOf(ForbiddenException);
    expect(await guard('author').canActivate(ctx)).toBe(true);
    expect(await guard('admin').canActivate(ctx)).toBe(true);
  });

  it('guards every /cms route via the controller', () => {
    expect(Reflect.getMetadata('__guards__', ExercisesController)).toContain(WriterGuard);
  });
});
