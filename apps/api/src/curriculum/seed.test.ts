import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../db';
import { groupSlugsFor } from './curriculum';
import { seedCurriculum } from './seed';
import * as s from './schema';

let db: Db;
const counts = async () =>
  Promise.all(
    [
      s.schoolType,
      s.schoolClass,
      s.orientationGroup,
      s.subject,
      s.groupSubject,
      s.book,
      s.chapter,
      s.section,
      s.topic,
    ].map(async (t) => (await db.select().from(t)).length),
  );
beforeAll(async () => {
  db = await createDb({ url: '', pgliteDir: 'memory://' });
});

describe('seedCurriculum', () => {
  it('leaves the same row counts when run twice', async () => {
    await seedCurriculum(db);
    const first = await counts();
    await seedCurriculum(db);
    expect(await counts()).toEqual(first);
    expect(first.every((n) => n > 0)).toBe(true);
  });

  it('maps Γ΄ subjects to groups exactly', async () => {
    const rows = await db
      .select({ subject: s.subject.name, group: s.orientationGroup.slug })
      .from(s.groupSubject)
      .innerJoin(s.subject, eq(s.subject.id, s.groupSubject.subjectId))
      .innerJoin(s.orientationGroup, eq(s.orientationGroup.id, s.groupSubject.groupId));
    const map: Record<string, string[]> = {};
    for (const r of rows) (map[r.subject] ??= []).push(r.group);
    for (const k in map) map[k].sort();
    expect(map).toEqual({
      'Νεοελληνική Γλώσσα και Λογοτεχνία': ['economics', 'health', 'humanities', 'sciences'],
      Μαθηματικά: ['economics', 'sciences'],
      Φυσική: ['health', 'sciences'],
      Χημεία: ['health', 'sciences'],
      Βιολογία: ['health'],
      'Αρχαία Ελληνικά': ['humanities'],
      Ιστορία: ['humanities'],
      Λατινικά: ['humanities'],
      'Οικονομία (ΑΟΘ)': ['economics'],
      Πληροφορική: ['economics'],
    });
  });

  it('exposes group slugs per class', async () => {
    expect((await groupSlugsFor(db, 'GEL', 'B')).sort()).toEqual(['humanities', 'sciences']);
    expect(await groupSlugsFor(db, 'GEL', 'C')).toHaveLength(4);
    expect(await groupSlugsFor(db, 'GEL', 'A')).toEqual([]);
    expect(await groupSlugsFor(db, 'EPAL', 'C')).toEqual([]);
  });
});
