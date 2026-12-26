import { BATTLE_TAG } from '@ai-tutor/content-schema';
import { eq } from 'drizzle-orm';
import type { Db } from '../db';
import { user } from '../identity/schema';
import { subjectObjectivesInOrder } from '../curriculum/curriculum';
import { searchTextOf } from './exercises';
import { exercise, exerciseObjective, exerciseVersion } from './schema';
import { DEV_BATTLE } from './seed-battle';

// Dev-only fixtures: never call this in production (db.module guards it). No password, so the account cannot log in.
export const DEV_AUTHOR_ID = 'dev-author';
export const DEV_REVIEWER_ID = 'dev-reviewer'; // second author: an author cannot approve their own version
export const DEV_EXERCISE_SLUG = 'dev-paragogos';

const body = {
  blocks: [
    { type: 'text', markdown: 'Δίνεται $f(x)=x^2$.' },
    { type: 'image', mediaId: 'dev-graph', alt: 'Γραφική παράσταση' },
    { type: 'part', label: 'α', prompt: 'Είναι η f παραγωγίσιμη;', answerRef: 'a' },
  ],
  answers: { a: { kind: 'mcq', options: ['ναι', 'όχι'], correct: 0 } },
};

const part = (answerRef: string, prompt: string) => ({
  type: 'part',
  label: 'α',
  prompt,
  answerRef,
});
const more = [
  {
    slug: 'dev-true-false',
    title: 'Σωστό ή Λάθος',
    answers: { a: { kind: 'true_false', correct: true } },
    prompt: 'Η $x^2$ είναι άρτια συνάρτηση.',
  },
  {
    slug: 'dev-multi-select',
    title: 'Πολλαπλή επιλογή',
    answers: { a: { kind: 'multi_select', options: ['$x^2$', '$x^3$', '$x^4$'], correct: [0, 2] } },
    prompt: 'Ποιες από τις παρακάτω συναρτήσεις είναι άρτιες;',
  },
  {
    slug: 'dev-numeric',
    title: 'Αριθμητική απάντηση',
    answers: { a: { kind: 'numeric', value: 4, tolerance: 0.01, unit: 'm' } },
    prompt: 'Υπολόγισε το $2^2$.',
  },
  {
    slug: 'dev-fill-blank',
    title: 'Συμπλήρωση κενών',
    answers: { a: { kind: 'fill_blank', blanks: [['2x'], ['άρτια', 'αρτια']] } },
    prompt: 'Η παράγωγος του $x^2$ είναι ___ και η $x^2$ είναι ___.',
  },
  {
    slug: 'dev-free-text',
    title: 'Ελεύθερο κείμενο',
    answers: {
      a: {
        kind: 'free_text',
        modelAnswer: 'Η $f$ είναι πολυώνυμο, άρα παραγωγίσιμη στο $\\mathbb{R}$.',
        rubric: ['Αναφέρει ότι είναι πολυώνυμο', 'Συμπεραίνει παραγωγισιμότητα'],
      },
    },
    prompt: 'Εξήγησε γιατί η $f(x)=x^2$ είναι παραγωγίσιμη.',
  },
  {
    slug: 'dev-matching',
    title: 'Αντιστοίχιση',
    answers: {
      a: {
        kind: 'matching',
        left: ['$x^3$', '$e^x$', '$\\sin x$'],
        right: ['$\\cos x$', '$3x^2$', '$e^x$'],
        pairs: [
          [0, 1],
          [1, 2],
          [2, 0],
        ],
      },
    },
    prompt: 'Αντιστοίχισε κάθε συνάρτηση με την παράγωγό της.',
  },
  {
    slug: 'dev-expression',
    title: 'Έκφραση',
    answers: { a: { kind: 'expression', expected: '2x+2' } },
    prompt: 'Γράψε το $2(x+1)$ σε απλή μορφή.',
  },
];

async function seedOne(
  db: Db,
  slug: string,
  title: string,
  b: typeof body,
  steps: { markdown: string }[],
  extra: { difficulty?: number; tags?: string[]; objectiveIds?: number[]; hint?: string } = {},
) {
  const [existing] = await db.select().from(exercise).where(eq(exercise.slug, slug));
  if (existing) return;
  const [ex] = await db
    .insert(exercise)
    .values({
      slug,
      title,
      subject: 'math',
      difficulty: extra.difficulty ?? 2,
      tags: ['dev', ...(extra.tags ?? [])],
      status: 'published',
      searchText: searchTextOf(title, b),
    })
    .returning();
  const [v] = await db
    .insert(exerciseVersion)
    .values({
      exerciseId: ex.id,
      version: 1,
      body: b,
      solution: { steps, hint: extra.hint },
      answerSpec: b.answers,
      publishedAt: new Date(),
      createdBy: DEV_AUTHOR_ID,
    })
    .returning();
  await db.update(exercise).set({ currentVersionId: v.id }).where(eq(exercise.id, ex.id));
  if (extra.objectiveIds?.length)
    await db
      .insert(exerciseObjective)
      .values(extra.objectiveIds.map((objectiveId) => ({ exerciseId: ex.id, objectiveId })));
}

/** Idempotent: keyed on the fixed user id and exercise slugs. The original exercise is seeded first so it keeps id 1. */
export async function seedDevContent(db: Db) {
  await db
    .insert(user)
    .values({
      id: DEV_AUTHOR_ID,
      name: 'Dev Author',
      email: 'dev-author@example.com',
      emailVerified: true,
      role: 'author',
    })
    .onConflictDoNothing();
  await db
    .insert(user)
    .values({
      id: DEV_REVIEWER_ID,
      name: 'Dev Reviewer',
      email: 'reviewer@example.com',
      emailVerified: true,
      role: 'author',
    })
    .onConflictDoNothing();
  await seedOne(db, DEV_EXERCISE_SLUG, 'Παράγωγος', body, [
    { markdown: 'Η $f$ είναι πολυώνυμο, άρα παραγωγίσιμη.' },
  ]);
  for (const m of more) {
    await seedOne(
      db,
      m.slug,
      m.title,
      {
        blocks: [{ type: 'text', markdown: 'Δίνεται $f(x)=x^2$.' }, part('a', m.prompt)],
        answers: m.answers,
      } as never,
      [{ markdown: 'Λύση βήμα προς βήμα.' }],
      { hint: 'Σκέψου τον κανόνα για το $x^n$.' },
    );
  }
  // One objective of each of the first two math chapters (none when the curriculum is not seeded).
  const objs = await subjectObjectivesInOrder(db, 'math');
  const chapters = [...new Set(objs.map((o) => o.chapterId))];
  for (const [i, [ch, difficulty, prompt, spec, step]] of DEV_BATTLE.entries()) {
    const o = objs.find((x) => x.chapterId === chapters[ch]);
    await seedOne(
      db,
      `dev-battle-${i + 1}`,
      `Μονομαχία ${i + 1}`,
      { blocks: [part('a', prompt)], answers: { a: spec } } as never,
      [{ markdown: step }],
      { difficulty, tags: [BATTLE_TAG], objectiveIds: o ? [o.id] : [] },
    );
  }
}
