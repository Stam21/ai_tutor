import { beforeAll, expect, it } from 'vitest';
import { createDb } from '../db';
import { exerciseBody } from '@ai-tutor/content-schema';
import { exercise, exerciseVersion } from './schema';
import { user } from '../identity/schema';
import { seedDevContent } from './seed';
import { battlePoolSizes, getPublished } from './public';

let db: Awaited<ReturnType<typeof createDb>>;
beforeAll(async () => {
  db = await createDb({ url: '', pgliteDir: 'memory://' });
});

it('seeding twice leaves eight published exercises and the battle pool', async () => {
  await seedDevContent(db);
  await seedDevContent(db);
  const rows = await db.select().from(exercise);
  expect(rows.filter((r) => !r.tags.includes('battle_eligible'))).toHaveLength(8);
  expect((await battlePoolSizes(db)).get('math')).toBeGreaterThanOrEqual(14);
  const pub = await getPublished(db, rows.find((r) => r.slug === 'dev-paragogos')!.id);
  expect(pub?.title).toBe('Παράγωγος');
  expect(pub?.blocks).toHaveLength(3);
});

it('new seeds pass content-schema validation and expose safe inputs', async () => {
  for (const v of await db.select().from(exerciseVersion))
    expect(exerciseBody.safeParse(v.body).success).toBe(true);
  const ft = (await db.select().from(exercise)).find((r) => r.slug === 'dev-fill-blank')!;
  const pub = await getPublished(db, ft.id);
  expect(pub?.inputs).toEqual({ a: { kind: 'fill_blank', blanks: 2 } });
  expect(typeof pub?.exerciseVersionId).toBe('number');
  const all = JSON.stringify(
    await Promise.all((await db.select().from(exercise)).map((r) => getPublished(db, r.id))),
  );
  expect(all).not.toMatch(/correct|tolerance|modelAnswer|rubric|"value"|2x|αρτια/);
});

it('dev-expression exposes an expression input without the expected answer', async () => {
  const ex = (await db.select().from(exercise)).find((r) => r.slug === 'dev-expression')!;
  const pub = await getPublished(db, ex.id);
  expect(pub?.inputs?.a?.kind).toBe('expression');
});

it('dev-matching exposes left/right texts but no pairs', async () => {
  const ex = (await db.select().from(exercise)).find((r) => r.slug === 'dev-matching')!;
  const pub = await getPublished(db, ex.id);
  expect(pub?.inputs).toEqual({
    a: {
      kind: 'matching',
      left: ['$x^3$', '$e^x$', '$\\sin x$'],
      right: ['$\\cos x$', '$3x^2$', '$e^x$'],
    },
  });
  expect(JSON.stringify(pub)).not.toContain('pairs');
});

it('seeds one reviewer author (idempotent), distinct from dev-author', async () => {
  await seedDevContent(db);
  const rows = (await db.select().from(user)).filter((u) => u.email === 'reviewer@example.com');
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ id: 'dev-reviewer', role: 'author' });
});
