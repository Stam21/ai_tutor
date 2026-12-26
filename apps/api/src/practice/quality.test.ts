import { beforeAll, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import { importBank } from '../content/bank';
import { exercise } from '../content/schema';
import { seedCurriculum } from '../curriculum/seed';
import { createDb, type Db } from '../db';
import { answerText, flagsOf, itemQuality, MIN_STUDENTS, type Stats } from './quality';
import { attempt } from './schema';

const usual: Stats = {
  ...{ students: 40, solved: 0.6, medianMs: 1, helped: 0, fit: 0.4, sameWrong: 0.3 },
};
it('flags what looks broken and nothing else', () => {
  expect(flagsOf(usual)).toEqual([]);
  expect(flagsOf({ ...usual, solved: 0.3, sameWrong: 0.8 })).toEqual(['key']);
  expect(flagsOf({ ...usual, students: 10, solved: 0.3, sameWrong: 0.8 })).toEqual([]); // 7 wrong answers
  expect(flagsOf({ ...usual, solved: 0.05 })).toEqual(['hard']);
  expect(flagsOf({ ...usual, solved: 1, fit: null })).toEqual(['easy']);
  expect(flagsOf({ ...usual, fit: -0.2 })).toEqual(['odd']);
});

it('shows a wrong answer, but never what a student wrote freely', () => {
  expect(answerText({ type: 'numeric', value: 4, unit: 'm' })).toBe('4 m');
  expect(
    answerText({
      a: { type: 'choices', selected: [0, 2] },
      b: { type: 'free_text', text: 'με λένε Άννα' },
    }),
  ).toBe('a: 1η επιλογή, 3η επιλογή');
  expect(answerText('x')).toBe('');
});

describe('item quality', () => {
  let db: Db;
  let ex: { id: number; currentVersionId: number | null }[];
  let n = 0;
  const say = (u: number, i: number, correct: boolean, value: number) =>
    db.insert(attempt).values({
      ...{ userId: `u${u}`, exerciseVersionId: ex[i].currentVersionId!, correct },
      ...{ idempotencyKey: `k${n++}`, answer: { type: 'numeric', value }, timeSpentMs: 1000 * u },
    });
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    await seedCurriculum(db);
    await importBank(db, 'math'); // waits for review there; here it is live
    await db.execute(
      sql`update content.exercise e set status = 'published',
        current_version_id = (select max(id) from content.exercise_version v where v.exercise_id = e.id)`,
    );
    ex = await db
      .select()
      .from(exercise)
      .where(and(eq(exercise.subject, 'math'), eq(exercise.status, 'published')))
      .limit(3);
    for (let u = 1; u <= 12; u++) {
      await say(u, 0, u <= 6, u); // good students are right
      await say(u, 1, u > 10, u > 10 ? 7 : 5); // ten of twelve give the same wrong answer
      await say(u, 1, true, 7); // a second try does not count
      if (u < MIN_STUDENTS) await say(u, 2, true, 1);
    }
  });

  it('counts first tries of enough students, and finds the answer key that is probably wrong', async () => {
    const [first, second, ...more] = await itemQuality(db);
    expect(more).toEqual([]);
    expect(first).toMatchObject({ id: ex[1].id, students: 12, flags: ['key'], wrongAnswer: '5' });
    expect(first.solved).toBeCloseTo(2 / 12);
    expect(first.sameWrong).toBe(1);
    expect(second).toMatchObject({ id: ex[0].id, solved: 0.5, medianMs: 6500, flags: [] });
    expect(second.sameWrong).toBeCloseTo(1 / 6);
    expect(second.wrongAnswer).toBe('');
  });
});
