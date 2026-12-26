import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../db';
import {
  backfillSearchText,
  createExercise,
  transitionExercise,
  updateExercise,
} from './exercises';
import { BadRequestException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { PublicContentController } from './public.controller';
import { objectiveIdsForChapter, objectiveIdsForSection } from '../curriculum/curriculum';
import { attempt } from '../practice/schema';
import { exercise, exerciseVersion } from './schema';
import {
  syllabusObjective,
  syllabusVersion,
  book,
  chapter,
  learningObjective,
  schoolClass,
  schoolType,
  section,
  subject,
  topic,
} from '../curriculum/schema';
import { getPublished, listPublished, publicQuery, searchPublished, searchQuery } from './public';

const input = (slug: string, o: object = {}) => ({
  slug,
  title: 'T',
  subject: 'math',
  difficulty: 3,
  tags: ['t'],
  objectiveIds: [],
  body: {
    blocks: [{ type: 'part', label: 'a', prompt: 'p', answerRef: 'a' }],
    answers: { a: { kind: 'true_false', correct: true } },
  },
  solution: { steps: [{ markdown: 'SECRET-STEP' }] },
  ...o,
});

describe('public content', () => {
  let db: Db;
  let user: string | null = null;
  const auth = { api: { getSession: async () => (user ? { user: { id: user } } : null) } };
  const id = async (r: Awaited<ReturnType<typeof createExercise>>) =>
    r.ok ? (r.value as { id: number }).id : -1;
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
  });

  it('detail has no answer spec or solution; drafts and review are hidden', async () => {
    const pubId = await id(await createExercise(db, input('p1'), 'u1'));
    const draftId = await id(await createExercise(db, input('d1'), 'u1'));
    const reviewId = await id(await createExercise(db, input('r1'), 'u1'));
    await transitionExercise(db, reviewId, { to: 'review' }, 'u1');
    await transitionExercise(db, pubId, { to: 'review' }, 'u1');
    await transitionExercise(db, pubId, { to: 'published' }, 'u2');

    const ex = await getPublished(db, pubId);
    const json = JSON.stringify(ex);
    expect(ex?.version).toBe(1);
    for (const k of ['answers', 'answerSpec', 'solution', 'SECRET-STEP', 'correct'])
      expect(json).not.toContain(k);
    expect(await getPublished(db, draftId)).toBeNull();
    expect(await getPublished(db, reviewId)).toBeNull();
    const list = await listPublished(db, publicQuery.parse({}));
    expect(list.items.map((i) => i.id)).toEqual([pubId]);
    expect(JSON.stringify(list)).not.toContain('SECRET-STEP');
  });

  it('keeps showing the published version while a new draft is in progress; archived is hidden', async () => {
    const eid = await id(await createExercise(db, input('p2'), 'u1'));
    await transitionExercise(db, eid, { to: 'review' }, 'u1');
    await transitionExercise(db, eid, { to: 'published' }, 'u2');
    await updateExercise(db, eid, { body: input('x').body }, 'u1');
    expect((await getPublished(db, eid))?.version).toBe(1);
    await transitionExercise(db, eid, { to: 'archived' }, 'u1');
    expect(await getPublished(db, eid)).toBeNull();
  });

  it('caps page size and paginates', async () => {
    expect(publicQuery.safeParse({ limit: '51' }).success).toBe(false);
    expect(publicQuery.parse({}).limit).toBe(20);
    const l = await listPublished(db, publicQuery.parse({ limit: '1', offset: '5' }));
    expect(l.items).toHaveLength(0);
    expect(l.total).toBeGreaterThan(0);
  });

  it('rejects bad difficulty/source/set and filters by set', async () => {
    for (const q of [
      { difficulty: '6' },
      { source: 'unknown' },
      { set: 'nope' },
      { set: 'chapter_review' },
    ])
      expect(publicQuery.safeParse(q).success).toBe(false);
    expect(publicQuery.safeParse({ source: 'Τράπεζα Θεμάτων', difficulty: '5' }).success).toBe(
      true,
    );
    const mk = async (slug: string, source: string, objectiveIds: number[] = []) => {
      const eid = await id(await createExercise(db, input(slug, { source, objectiveIds }), 'u1'));
      await transitionExercise(db, eid, { to: 'review' }, 'u1');
      await transitionExercise(db, eid, { to: 'published' }, 'u2');
      return eid;
    };
    // Two chapters, each with one objective.
    await db.insert(schoolType).values({ id: 'T1', name: 'T' });
    const [cls] = await db
      .insert(schoolClass)
      .values({ schoolTypeId: 'T1', code: 'C', name: 'C' })
      .returning();
    const [sub] = await db
      .insert(subject)
      .values({ classId: cls.id, slug: 'set-sub', name: 'S' })
      .returning();
    const [bk] = await db.insert(book).values({ subjectId: sub.id, title: 'B' }).returning();
    const objIn = async (n: string) => {
      const [ch] = await db.insert(chapter).values({ bookId: bk.id, title: n }).returning();
      const [sec] = await db.insert(section).values({ chapterId: ch.id, title: n }).returning();
      const [top] = await db.insert(topic).values({ sectionId: sec.id, title: n }).returning();
      const [obj] = await db
        .insert(learningObjective)
        .values({ topicId: top.id, description: n })
        .returning();
      return { chapterId: ch.id, objectiveId: obj.id };
    };
    const inCh = await objIn('in');
    const outCh = await objIn('out');
    const pan = await mk('s-pan', 'Πανελλαδικές', [inCh.objectiveId]);
    const orig = await mk('s-orig', 'original', [inCh.objectiveId]);
    const panOut = await mk('s-pan-out', 'Πανελλαδικές', [outCh.objectiveId]);
    const ids = async (q: object, chapterId?: number) =>
      (
        await listPublished(
          db,
          publicQuery.parse(q),
          chapterId ? await objectiveIdsForChapter(db, chapterId) : undefined,
        )
      ).items.map((i) => i.id);
    expect(
      await ids({ set: 'past_papers_by_chapter', chapter: String(inCh.chapterId) }, inCh.chapterId),
    ).toEqual([pan]);
    expect(
      (
        await ids({ set: 'chapter_review', chapter: String(inCh.chapterId) }, inCh.chapterId)
      ).sort(),
    ).toEqual([pan, orig].sort());
    expect(
      await ids({ set: 'chapter_review', chapter: String(outCh.chapterId) }, outCh.chapterId),
    ).toEqual([panOut]);

    // section filter: only exercises linked to that section; combinable with chapter and set; invalid id rejected.
    const secOf = async (chapterId: number) =>
      (await db.select().from(section).where(eq(section.chapterId, chapterId)))[0].id;
    const inSec = await secOf(inCh.chapterId);
    const outSec = await secOf(outCh.chapterId);
    const bySec = async (q: object, sectionId: number) =>
      (
        await listPublished(
          db,
          publicQuery.parse(q),
          undefined,
          undefined,
          undefined,
          await objectiveIdsForSection(db, sectionId),
        )
      ).items.map((i) => i.id);
    expect((await bySec({ section: String(inSec) }, inSec)).sort()).toEqual([pan, orig].sort());
    expect(await bySec({ section: String(outSec) }, outSec)).toEqual([panOut]);
    expect(await bySec({ section: String(inSec), set: 'past_papers_by_chapter' }, inSec)).toEqual([
      pan,
    ]);
    const both = publicQuery.parse({
      section: String(inSec),
      chapter: String(inCh.chapterId),
      set: 'past_papers_by_chapter',
    });
    expect(
      (
        await listPublished(
          db,
          both,
          await objectiveIdsForChapter(db, inCh.chapterId),
          undefined,
          undefined,
          await objectiveIdsForSection(db, inSec),
        )
      ).items.map((i) => i.id),
    ).toEqual([pan]);
    for (const bad of ['abc', '0', '-1', '1.5'])
      expect(publicQuery.safeParse({ section: bad }).success).toBe(false);
    await expect(
      new PublicContentController(db, {} as never).list({ section: 'abc' }, {}, {
        setHeader: () => undefined,
      } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('public controller responses never leak the answer key; unpublished is 404', async () => {
    const ANSWER = 'ZZ-KNOWN-ANSWER-42';
    const body = {
      blocks: [{ type: 'part', label: 'a', prompt: 'p', answerRef: 'a' }],
      answers: { a: { kind: 'expression', expected: ANSWER } },
    };
    const o = { body, solution: { steps: [{ markdown: ANSWER }] } };
    const pubId = await id(await createExercise(db, input('leak-pub', o), 'u1'));
    const draftId = await id(await createExercise(db, input('leak-draft', o), 'u1'));
    await transitionExercise(db, pubId, { to: 'review' }, 'u1');
    await transitionExercise(db, pubId, { to: 'published' }, 'u2');

    const ctl = new PublicContentController(db, auth as never);
    const res = { setHeader: () => undefined } as never;
    const detail = JSON.stringify(await ctl.get(pubId, res, {}));
    const list = JSON.stringify(await ctl.list({ limit: '50' }, {}, res));
    expect(detail).toContain('leak-pub');
    expect(list).toContain('leak-pub');
    for (const out of [detail, list]) {
      expect(out).not.toContain(ANSWER);
      expect(out).not.toContain('"solution"');
      expect(out).not.toContain('"answerSpec"');
    }
    await expect(ctl.get(draftId, res, {})).rejects.toBeInstanceOf(NotFoundException);
  });

  it('subject tree route returns 404 for an unknown subject', async () => {
    const ctl = new PublicContentController(db, auth as never);
    await expect(ctl.tree(99999, { setHeader: () => undefined } as never)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('unsolved excludes correct attempts of the user; anonymous gets 401; inSyllabus uses the latest syllabus', async () => {
    const mk = async (slug: string, objectiveIds: number[] = []) => {
      const eid = await id(await createExercise(db, input(slug, { objectiveIds }), 'u1'));
      await transitionExercise(db, eid, { to: 'review' }, 'u1');
      await transitionExercise(db, eid, { to: 'published' }, 'u2');
      return eid;
    };
    const [cls] = await db.select().from(schoolClass).limit(1);
    const [sub] = await db
      .insert(subject)
      .values({ classId: cls.id, slug: 'syl-sub', name: 'S' })
      .returning();
    const [bk] = await db.insert(book).values({ subjectId: sub.id, title: 'B' }).returning();
    const [ch] = await db.insert(chapter).values({ bookId: bk.id, title: 'c' }).returning();
    const [sec] = await db.insert(section).values({ chapterId: ch.id, title: 's' }).returning();
    const [top] = await db.insert(topic).values({ sectionId: sec.id, title: 't' }).returning();
    const [cur, old] = await db
      .insert(learningObjective)
      .values([
        { topicId: top.id, description: 'cur' },
        { topicId: top.id, description: 'old' },
      ])
      .returning();
    const [vNew, vOld] = await db
      .insert(syllabusVersion)
      .values([
        { subjectId: sub.id, examYear: 2031 },
        { subjectId: sub.id, examYear: 2030 },
      ])
      .returning();
    await db.insert(syllabusObjective).values([
      { syllabusVersionId: vNew.id, objectiveId: cur.id },
      { syllabusVersionId: vOld.id, objectiveId: old.id },
    ]);
    const solved = await mk('uns-solved', [cur.id]);
    const open = await mk('uns-open', [cur.id]);
    const outside = await mk('uns-outside', [old.id]);
    const [v] = await db
      .select()
      .from(exerciseVersion)
      .where(eq(exerciseVersion.exerciseId, solved));
    await db.insert(attempt).values({
      userId: 'learner',
      exerciseVersionId: v.id,
      idempotencyKey: 'k1',
      answer: {},
      correct: true,
      timeSpentMs: 1,
    });

    const ctl = new PublicContentController(db, auth as never);
    const res = { setHeader: () => undefined } as never;
    const ids = async (q: object) =>
      ((await ctl.list({ limit: '50', ...q }, {}, res)) as { items: { id: number }[] }).items.map(
        (i) => i.id,
      );
    user = 'learner';
    expect(await ids({})).toContain(solved);
    const uns = await ids({ unsolved: 'true' });
    expect(uns).not.toContain(solved);
    expect(uns).toContain(open);
    user = 'someone-else';
    expect(await ids({ unsolved: 'true' })).toContain(solved);
    user = null;
    await expect(ctl.list({ unsolved: 'true' }, {}, res)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(await ids({})).toContain(solved);
    const syl = await ids({ inSyllabus: 'true' });
    expect(syl).toContain(open);
    expect(syl).not.toContain(outside);
    expect(await ids({})).toContain(outside);
  });
});

describe('search', () => {
  it('is accent/case/final-sigma insensitive, typo tolerant, published-only, no answers', async () => {
    const db = await createDb({ url: '', pgliteDir: 'memory://' });
    const mk = async (slug: string, title: string, publish: boolean, o: object = {}) => {
      const r = await createExercise(db, input(slug, { title, ...o }), 'u1');
      const eid = r.ok ? (r.value as { id: number }).id : -1;
      if (publish) {
        await transitionExercise(db, eid, { to: 'review' }, 'u1');
        await transitionExercise(db, eid, { to: 'published' }, 'u2');
      }
      return eid;
    };
    const a = await mk('s1', 'Άσκηση στην παράγωγο', true, { year: 2020 });
    await mk('s2', 'Παράγωγος συνάρτησης', true);
    await mk('s3', 'Παράγωγος πρόχειρη', false);
    const ids = async (q: string, extra = {}) =>
      (await searchPublished(db, searchQuery.parse({ q, ...extra }))).items.map((i) => i.id).sort();
    const same = await ids('ΆΣΚΗΣΗ');
    expect(same).toEqual([a]);
    expect(await ids('άσκηση')).toEqual(same);
    expect(await ids('ασκηση')).toEqual(same);
    const deriv = await ids('παραγωγος');
    expect(deriv).toHaveLength(2);
    expect(await ids('παραγογος')).toEqual([deriv[1]]); // typo: matches the exact-word title
    expect(await ids('παραγωγος', { year: '2020' })).toEqual([a]);
    const json = JSON.stringify(await searchPublished(db, searchQuery.parse({ q: 'παραγωγος' })));
    for (const k of ['solution', 'answerSpec', 'SECRET-STEP']) expect(json).not.toContain(k);
  });
});

describe('search_text upkeep', () => {
  it('follows a rename of a published exercise and is backfilled when null', async () => {
    const db = await createDb({ url: '', pgliteDir: 'memory://' });
    const r = await createExercise(db, input('rn', { title: 'Όριο ακολουθίας' }), 'u1');
    const eid = (r as { value: { id: number } }).value.id;
    await transitionExercise(db, eid, { to: 'review' }, 'u1');
    await transitionExercise(db, eid, { to: 'published' }, 'u2');
    const ids = async (q: string) =>
      (await searchPublished(db, searchQuery.parse({ q }))).items.map((i) => i.id);
    await updateExercise(db, eid, { title: 'Ολοκλήρωμα' }, 'u1');
    expect(await ids('Ολοκλήρωμα')).toEqual([eid]);
    expect(await ids('Όριο')).toEqual([]);
    await db.update(exercise).set({ searchText: null }).where(eq(exercise.id, eid));
    expect(await ids('Ολοκλήρωμα')).toEqual([]);
    await backfillSearchText(db);
    await backfillSearchText(db);
    expect(await ids('Ολοκλήρωμα')).toEqual([eid]);
  });
});
