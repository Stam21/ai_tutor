import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../db';
import { groupsForClass, prerequisitesOf, subjectTree } from './curriculum';
import * as s from './schema';

let db: Db;
beforeAll(async () => {
  db = await createDb({ pgliteDir: 'memory://' });
});

describe('prerequisitesOf', () => {
  it('returns transitive prerequisites and survives a cycle', async () => {
    await db.insert(s.schoolType).values({ id: 'GEL', name: 'ΓΕΛ' });
    const [c] = await db
      .insert(s.schoolClass)
      .values({ schoolTypeId: 'GEL', code: 'C', name: 'Γ' })
      .returning();
    const [sub] = await db
      .insert(s.subject)
      .values({ classId: c.id, slug: 'math', name: 'Μαθηματικά' })
      .returning();
    const [b] = await db.insert(s.book).values({ subjectId: sub.id, title: 'b' }).returning();
    const [ch] = await db.insert(s.chapter).values({ bookId: b.id, title: 'c' }).returning();
    const [se] = await db.insert(s.section).values({ chapterId: ch.id, title: 's' }).returning();
    const [t] = await db.insert(s.topic).values({ sectionId: se.id, title: 't' }).returning();
    const o = await db
      .insert(s.learningObjective)
      .values([1, 2, 3].map((i) => ({ topicId: t.id, description: `o${i}` })))
      .returning();
    const [a, b2, c3] = o.map((x) => x.id);
    await db.insert(s.objectivePrerequisite).values([
      { objectiveId: a, prerequisiteId: b2 },
      { objectiveId: b2, prerequisiteId: c3 },
      { objectiveId: c3, prerequisiteId: a }, // cycle
    ]);
    expect(await prerequisitesOf(db, a)).toEqual([b2, c3].sort((x, y) => x - y));
  });
});

describe('subjectTree', () => {
  it('nests books → chapters → sections → topics → objectives', async () => {
    const [sub] = await db.select().from(s.subject).where(eq(s.subject.slug, 'math'));
    const tree = await subjectTree(db, sub.id);
    const topic = tree?.books[0].chapters[0].sections[0].topics[0];
    expect(topic?.objectives.map((x) => x.description)).toEqual(['o1', 'o2', 'o3']);
  });
});

describe('subjectTree order', () => {
  it('returns chapters and sections in book order, not insertion or alphabetical order', async () => {
    const [c] = await db.select().from(s.schoolClass);
    const [sub] = await db
      .insert(s.subject)
      .values({ classId: c.id, slug: 'ord', name: 'Ord' })
      .returning();
    const [b] = await db.insert(s.book).values({ subjectId: sub.id, title: 'b' }).returning();
    const chs = await db
      .insert(s.chapter)
      .values([
        { bookId: b.id, title: 'Γ', position: 3 },
        { bookId: b.id, title: 'Α', position: 2 },
        { bookId: b.id, title: 'Β', position: 1 },
      ])
      .returning();
    await db.insert(s.section).values([
      { chapterId: chs[0].id, title: 'z', position: 2 },
      { chapterId: chs[0].id, title: 'a', position: 3 },
      { chapterId: chs[0].id, title: 'm', position: 1 },
    ]);
    const tree = await subjectTree(db, sub.id);
    expect(tree?.books[0].chapters.map((x) => x.title)).toEqual(['Β', 'Α', 'Γ']);
    expect(tree?.books[0].chapters[2].sections.map((x) => x.title)).toEqual(['m', 'z', 'a']);
  });
});

describe('groupsForClass', () => {
  it('lets one subject belong to two groups without duplicating the row', async () => {
    const [c] = await db.select().from(s.schoolClass);
    const [phys] = await db
      .insert(s.subject)
      .values({ classId: c.id, slug: 'physics-c', name: 'Φυσική Γ' })
      .returning();
    const gs = await db
      .insert(s.orientationGroup)
      .values([
        { classId: c.id, slug: 'sciences', name: 'Θετικών' },
        { classId: c.id, slug: 'health', name: 'Υγείας' },
      ])
      .returning();
    await db.insert(s.groupSubject).values(gs.map((g) => ({ groupId: g.id, subjectId: phys.id })));
    const groups = await groupsForClass(db, c.id);
    expect(groups.filter((g) => g.subjects.some((x) => x.id === phys.id))).toHaveLength(2);
    expect((await db.select().from(s.subject)).filter((x) => x.slug === 'physics-c')).toHaveLength(
      1,
    );
  });
});
