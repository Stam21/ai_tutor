import { and, avg, count, desc, eq, gt, inArray, isNotNull, ne, notInArray, or } from 'drizzle-orm';
import { z } from 'zod';
import { checkText } from '@ai-tutor/content-schema/text-filter';
import type { Result } from '../content/exercises';
import { cardsOf } from '../content/public';
import { subjectSlugs } from '../curriculum/curriculum';
import type { Db } from '../db';
import { peopleOf } from '../identity/directory';
import { childrenWithNames } from '../identity/parent';
import { ageOn } from '../identity/profile';
import { solved } from '../practice/library';
import { itemQuality } from '../practice/quality';
import { normalizeGreek } from '../text/greek';
import { marketplaceOn, freeIds, onSale } from './access';
import { allSales, feePercent, refreshPayouts, salesOf } from './sales';
import {
  product,
  productReview,
  purchase,
  purchaseRequest,
  teacher,
  type ProductBody,
} from './schema';

const no = (status: 400 | 403 | 404 | 409, error: unknown): Result<never> => ({
  ...{ ok: false, status, error },
});
const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const missing = () => no(404, 'not found');
const problems = (e: z.ZodError) =>
  no(
    400,
    e.issues.map((i) => ({ path: i.path, message: i.message })),
  );

// ---- teachers ----

/** The check digit of a Greek tax number. */
export const validAfm = (s: string) =>
  /^\d{9}$/.test(s) &&
  s !== '000000000' &&
  ([...s.slice(0, 8)].reduce((sum, d, i) => sum + Number(d) * 2 ** (8 - i), 0) % 11) % 10 ===
    Number(s[8]);

export const teacherInput = z.object({
  displayName: z.string().trim().min(3).max(60),
  bio: z.string().trim().min(40).max(1500),
  subjects: z.array(z.string().max(40)).min(1).max(8),
  qualifications: z.string().trim().min(10).max(1000),
  legalName: z.string().trim().min(5).max(120),
  afm: z.string().trim().refine(validAfm, 'afm'),
  employment: z.enum(['freelance', 'private', 'public', 'other']),
  ownWork: z.literal(true), // says that everything they will sell is their own
});

const teacherOf = async (db: Db, userId: string) =>
  (await db.select().from(teacher).where(eq(teacher.userId, userId)))[0];

/** Applies, or changes the application. What an administrator checked cannot change after approval; the public text can. */
export async function applyAsTeacher(db: Db, userId: string, raw: unknown): Promise<Result<null>> {
  const p = teacherInput.safeParse(raw);
  if (!p.success) return problems(p.error);
  const known = await subjectSlugs(db);
  if (!p.data.subjects.every((s) => known.includes(s))) return no(400, 'unknown subject');
  const person = (await peopleOf(db, [userId])).get(userId);
  if (person?.role === 'student' && (!person.birthDate || ageOn(person.birthDate) < 18))
    return no(403, 'adults only');
  const old = await teacherOf(db, userId);
  if (old?.status === 'suspended') return no(403, 'suspended');
  const { displayName, bio, subjects, qualifications, legalName, afm, employment } = p.data;
  const open = { displayName, bio, subjects };
  if (old?.status === 'approved') {
    // names and texts are public, so contact details would let sales go around the platform
    if (checkText(displayName, bio).verdict === 'block') return no(400, { text: true });
    await db.update(teacher).set(open).where(eq(teacher.id, old.id));
    return ok(null);
  }
  const set = {
    ...open,
    qualifications,
    legalName,
    afm,
    employment,
    status: 'pending',
    note: null,
  };
  await db
    .insert(teacher)
    .values({ userId, ...set })
    .onConflictDoUpdate({ target: teacher.userId, set });
  return ok(null);
}

/** The teacher's own page: state, products with sales, and how students do on the exercises (10 students or more). */
export async function teacherHome(db: Db, userId: string) {
  const t = await teacherOf(db, userId);
  if (!t) return { state: 'none' as const };
  const profile = {
    ...{ displayName: t.displayName, bio: t.bio, subjects: t.subjects, afm: t.afm },
    ...{ qualifications: t.qualifications, legalName: t.legalName, employment: t.employment },
  };
  if (t.status !== 'approved') return { state: t.status, note: t.note, profile };
  const [payouts, sales, rows, ratings] = await Promise.all([
    refreshPayouts(db, t),
    salesOf(db, t.id),
    db.select().from(product).where(eq(product.teacherId, t.id)).orderBy(desc(product.id)),
    ratingsOf(db),
  ]);
  return {
    ...{ state: t.status, id: t.id, note: t.note, profile, payouts, feePercent: feePercent() },
    products: rows.map((p) => ({
      ...{ id: p.id, status: p.status, note: p.note, onSale: !!p.live && p.status !== 'archived' },
      ...{ title: p.draft.title, kind: p.draft.kind, priceCents: p.draft.priceCents },
      ...(sales.find((s) => s.productId === p.id) ?? { sold: 0, refunded: 0, earnedCents: 0 }),
      ...(ratings.get(p.id) ?? { rating: null, reviews: 0 }),
    })),
    // the author flags and wrong answers of itemQuality stay with staff
    exercises: (await itemQuality(db, userId)).map(({ id, title, students, solved, helped }) => ({
      ...{ id, title, students, solved, helped },
    })),
  };
}

// ---- products ----

const ids = z.array(z.number().int().positive()).max(60);
const sections = z.array(
  z.object({ title: z.string().trim().max(100), goal: z.string().trim().max(500), exercises: ids }),
);
const work = z
  .object({
    kind: z.enum(['pack', 'roadmap']),
    subject: z.string().min(1).max(40),
    title: z.string().trim().min(1).max(100),
    description: z.string().trim().max(3000),
    priceCents: z.number().int().min(0).max(20_000),
    free: z.number().int().min(1).max(5),
    sections: sections.min(1).max(40),
  })
  .refine((p) => p.kind === 'roadmap' || p.sections.length === 1, { path: ['sections'] });
/** What a product needs before someone reviews it. */
const complete = work.superRefine((p, ctx) => {
  const need = (yes: boolean, path: string) => {
    if (!yes) ctx.addIssue({ code: 'custom', path: [path], message: 'incomplete' });
  };
  const all = p.sections.flatMap((s) => s.exercises);
  need(p.title.length >= 5, 'title');
  need(p.description.length >= 40, 'description');
  need(p.priceCents >= 200, 'priceCents');
  need(new Set(all).size === all.length, 'duplicate');
  need(
    p.sections.every((s) => s.exercises.length > 0),
    'sections',
  );
  if (p.kind === 'pack') need(all.length >= 5 && all.length > p.free, 'exercises');
  else {
    need(p.sections.length >= 2, 'weeks');
    need(
      p.sections.every((s) => s.title.length >= 3),
      'weekTitle',
    );
  }
});

/** Exercises that cannot be in the product: not published, a battle question, or another teacher's. */
async function unusable(db: Db, p: ProductBody, ownerId: string) {
  const all = p.sections.flatMap((s) => s.exercises);
  const cards = await cardsOf(db, all);
  return all.filter((id) => {
    const c = cards.get(id);
    return !c || (c.ownerId !== null && c.ownerId !== ownerId);
  });
}

async function ownProduct(db: Db, userId: string, id: number) {
  const [r] = await db
    .select({ product })
    .from(product)
    .innerJoin(teacher, eq(teacher.id, product.teacherId))
    .where(and(eq(product.id, id), eq(teacher.userId, userId), eq(teacher.status, 'approved')));
  return r?.product;
}

export async function getOwnProduct(db: Db, userId: string, id: number) {
  const p = await ownProduct(db, userId, id);
  if (!p) return missing();
  const cards = await cardsOf(
    db,
    p.draft.sections.flatMap((s) => s.exercises),
  );
  return ok({
    ...{ id: p.id, status: p.status, note: p.note, onSale: !!p.live, draft: p.draft },
    titles: Object.fromEntries([...cards].map(([k, c]) => [k, c.title])),
  });
}

/** Creates (no id) or edits a product. Buyers keep the approved copy until the new one is approved. */
export async function saveProduct(
  db: Db,
  userId: string,
  id: number | null,
  raw: unknown,
): Promise<Result<{ id: number }>> {
  const p = work.safeParse(raw);
  if (!p.success) return problems(p.error);
  const t = await teacherOf(db, userId);
  if (t?.status !== 'approved') return no(403, 'not a teacher');
  if (!(await subjectSlugs(db)).includes(p.data.subject)) return no(400, 'unknown subject');
  const set = { draft: p.data, status: 'draft', updatedAt: new Date() };
  if (id === null) {
    const [made] = await db
      .insert(product)
      .values({ teacherId: t.id, ...set })
      .returning({ id: product.id });
    return ok(made);
  }
  const old = await ownProduct(db, userId, id);
  if (!old) return missing();
  if (old.live && old.live.kind !== p.data.kind) return no(409, 'kind is fixed');
  await db.update(product).set(set).where(eq(product.id, id));
  return ok({ id });
}

/** The teacher's moves: ask for a review, take it back, stop selling. */
export async function moveProduct(
  db: Db,
  userId: string,
  id: number,
  raw: unknown,
): Promise<Result<null>> {
  const p = z.object({ to: z.enum(['review', 'draft', 'archived']) }).safeParse(raw);
  if (!p.success) return problems(p.error);
  const { to } = p.data;
  const old = await ownProduct(db, userId, id);
  if (!old) return missing();
  if (to === 'review') {
    if (old.status !== 'draft') return no(409, 'not a draft');
    const done = complete.safeParse(old.draft);
    if (!done.success) return problems(done.error);
    const bad = await unusable(db, done.data, userId);
    if (bad.length) return no(400, [{ path: ['unusable'], message: bad.join(', ') }]);
  }
  await db
    .update(product)
    .set({ status: to, updatedAt: new Date(), ...(to === 'review' ? { note: null } : {}) })
    .where(eq(product.id, id));
  return ok(null);
}

// ---- the shop ----

async function ratingsOf(db: Db) {
  const rows = await db
    .select({ id: productReview.productId, r: avg(productReview.rating), n: count() })
    .from(productReview)
    .where(eq(productReview.status, 'visible'))
    .groupBy(productReview.productId);
  return new Map(rows.map((x) => [x.id, { rating: Number(x.r), reviews: x.n }]));
}

type Card = {
  id: number;
  kind: ProductBody['kind'];
  subject: string;
  title: string;
  priceCents: number;
  exercises: number;
  weeks: number;
  teacher: { id: number; name: string };
  rating: number | null;
  reviews: number;
};
export const shopQuery = z.object({
  subject: z.string().max(40).optional(),
  kind: z.enum(['pack', 'roadmap']).optional(),
  q: z.string().trim().max(100).optional(),
  maxCents: z.coerce.number().int().positive().optional(),
  sort: z.enum(['new', 'rating', 'price']).default('new'),
  teacher: z.coerce.number().int().positive().optional(),
});

// shortcut: reads every product on sale and filters here, move the filters into SQL at a few hundred products.
export async function shop(db: Db, q: z.infer<typeof shopQuery>): Promise<Card[]> {
  const rows = await db
    .select({ id: product.id, live: product.live, teacher })
    .from(product)
    .innerJoin(teacher, eq(teacher.id, product.teacherId))
    .where(and(onSale, q.teacher ? eq(teacher.id, q.teacher) : undefined))
    .orderBy(desc(product.id));
  const ratings = await ratingsOf(db);
  const text = normalizeGreek(q.q ?? '');
  const found = rows
    .map(({ id, live, teacher: t }) => ({ card: cardOf(id, live!, t, ratings), live: live! }))
    .filter(
      ({ card, live }) =>
        (!q.subject || card.subject === q.subject) &&
        (!q.kind || card.kind === q.kind) &&
        (!q.maxCents || card.priceCents <= q.maxCents) &&
        normalizeGreek(
          [
            ...[card.title, live.description, card.teacher.name],
            ...live.sections.map((s) => `${s.title} ${s.goal}`),
          ].join(' '),
        ).includes(text),
    )
    .map((x) => x.card);
  if (q.sort === 'price') found.sort((a, b) => a.priceCents - b.priceCents);
  if (q.sort === 'rating')
    found.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.reviews - a.reviews);
  return found;
}

/** For suggestions: products of a subject on sale that the student neither has nor sells, with their exercises. */
export async function packsFor(db: Db, userId: string, subject: string) {
  if (!marketplaceOn()) return [];
  const has = db
    .select({ id: purchase.productId })
    .from(purchase)
    .where(and(eq(purchase.studentId, userId), inArray(purchase.status, ['paid', 'disputed'])));
  const rows = await db
    .select({ id: product.id, live: product.live })
    .from(product)
    .innerJoin(teacher, eq(teacher.id, product.teacherId))
    .where(and(onSale, ne(teacher.userId, userId), notInArray(product.id, has)))
    .orderBy(desc(product.id));
  return rows
    .filter((r) => r.live!.subject === subject)
    .map(({ id, live }) => ({
      ...{ id, title: live!.title },
      exercises: live!.sections.flatMap((s) => s.exercises),
    }));
}

const cardOf = (
  id: number,
  live: ProductBody,
  t: typeof teacher.$inferSelect,
  ratings: Awaited<ReturnType<typeof ratingsOf>>,
): Card => ({
  ...{ id, kind: live.kind, subject: live.subject, title: live.title, priceCents: live.priceCents },
  exercises: live.sections.flatMap((s) => s.exercises).length,
  weeks: live.kind === 'roadmap' ? live.sections.length : 0,
  teacher: { id: t.id, name: t.displayName },
  ...(ratings.get(id) ?? { rating: null, reviews: 0 }),
});

export async function storefront(db: Db, teacherId: number) {
  const [t] = await db
    .select()
    .from(teacher)
    .where(and(eq(teacher.id, teacherId), eq(teacher.status, 'approved')));
  if (!t) return null;
  return {
    teacher: {
      ...{ id: t.id, name: t.displayName, bio: t.bio, subjects: t.subjects },
      qualifications: t.qualifications,
    },
    products: await shop(db, { teacher: teacherId, sort: 'new' }),
  };
}

/** A product page. Titles of all exercises are public; the exercises themselves open only where `open` is true. */
export async function productPage(db: Db, id: number, userId?: string) {
  const mine = userId
    ? await db
        .select()
        .from(purchase)
        .where(
          and(
            eq(purchase.productId, id),
            inArray(purchase.status, ['paid', 'disputed']),
            or(eq(purchase.studentId, userId), eq(purchase.buyerId, userId)),
          ),
        )
    : [];
  const bought = mine.some((p) => p.studentId === userId && p.status === 'paid');
  const [row] = await db
    .select({ product, teacher })
    .from(product)
    .innerJoin(teacher, eq(teacher.id, product.teacherId))
    .where(and(eq(product.id, id), isNotNull(product.live), mine.length ? undefined : onSale));
  if (!row) return null; // off sale: only for those who have it
  const live = row.product.live!;
  const all = live.sections.flatMap((s) => s.exercises);
  const cards = await cardsOf(db, all);
  const free = freeIds(live);
  const person = userId ? (await peopleOf(db, [userId])).get(userId) : undefined;
  const reviews = await db
    .select()
    .from(productReview)
    .where(eq(productReview.productId, id))
    .orderBy(desc(productReview.createdAt));
  const own = reviews.find((r) => r.userId === userId);
  const done = userId ? new Set(await solved(db, userId)) : new Set<number>();
  const isOwner = userId === row.teacher.userId;
  return {
    ...cardOf(id, live, row.teacher, await ratingsOf(db)),
    description: live.description,
    onSale: row.product.status !== 'archived' && row.teacher.status === 'approved',
    sections: live.sections.map((s) => ({
      ...{ title: s.title, goal: s.goal },
      exercises: s.exercises.flatMap((x) => {
        const c = cards.get(x);
        if (!c) return []; // taken down since
        const open = bought || isOwner || free.includes(x) || c.ownerId === null;
        return [{ id: x, title: c.title, difficulty: c.difficulty, open, done: done.has(x) }];
      }),
    })),
    comments: reviews
      .filter((r) => r.status === 'visible' && r.text)
      .slice(0, 50)
      .map((r) => ({ id: r.id, rating: r.rating, text: r.text, at: r.createdAt })),
    me: person
      ? {
          bought,
          own: isOwner,
          parent: person.role === 'parent',
          minor: person.role === 'student' && (!person.birthDate || ageOn(person.birthDate) < 18),
          asked:
            (
              await db
                .select()
                .from(purchaseRequest)
                .where(
                  and(eq(purchaseRequest.studentId, userId!), eq(purchaseRequest.productId, id)),
                )
            ).length > 0,
          children: (await childrenWithNames(db, userId!)).map((c) => ({
            ...c,
            bought: mine.some((p) => p.studentId === c.id && p.status === 'paid'),
          })),
          review: own ? { rating: own.rating, text: own.text, status: own.status } : null,
        }
      : null,
  };
}

// ---- reviews ----

const reviewInput = z.object({
  rating: z.number().int().min(1).max(5),
  text: z.string().trim().max(1000),
});
/** Only a student who has the product. Doubtful text waits for staff, and so does anything written after a removal. */
export async function review(
  db: Db,
  userId: string,
  productId: number,
  raw: unknown,
): Promise<Result<{ held: boolean }>> {
  const p = reviewInput.safeParse(raw);
  if (!p.success) return problems(p.error);
  const [has] = await db
    .select({ id: purchase.id })
    .from(purchase)
    .where(
      and(
        eq(purchase.productId, productId),
        eq(purchase.studentId, userId),
        eq(purchase.status, 'paid'),
      ),
    );
  if (!has) return no(403, 'buyers only');
  const { verdict } = checkText(p.data.text);
  if (verdict === 'block') return no(400, { text: true });
  const mine = and(eq(productReview.productId, productId), eq(productReview.userId, userId));
  const [old] = await db.select().from(productReview).where(mine);
  const held = verdict === 'hold' || (!!old && old.status !== 'visible');
  const set = {
    ...p.data,
    status: held ? 'held' : 'visible',
    reported: false,
    createdAt: new Date(),
  };
  await db
    .insert(productReview)
    .values({ productId, userId, ...set })
    .onConflictDoUpdate({ target: [productReview.productId, productReview.userId], set });
  return ok({ held });
}

export async function reportReview(db: Db, id: number): Promise<Result<null>> {
  const r = await db
    .update(productReview)
    .set({ reported: true })
    .where(eq(productReview.id, id))
    .returning({ id: productReview.id });
  return r.length ? ok(null) : missing();
}

// ---- staff ----

/** What waits for staff. Applications hold tax numbers, so only administrators get them, and the sales. */
export async function deskOf(db: Db, admin: boolean) {
  const inReview = await db
    .select({ p: product, name: teacher.displayName })
    .from(product)
    .innerJoin(teacher, eq(teacher.id, product.teacherId))
    .where(or(eq(product.status, 'review'), eq(product.status, 'published')))
    .orderBy(product.updatedAt);
  return {
    admin,
    teachers: admin ? await db.select().from(teacher).orderBy(desc(teacher.id)) : [],
    products: await Promise.all(
      inReview.map(async ({ p, name }) => {
        const body = p.status === 'review' ? p.draft : p.live!;
        const cards = await cardsOf(
          db,
          body.sections.flatMap((s) => s.exercises),
        );
        return {
          ...{ id: p.id, status: p.status, teacher: name, body, isNew: !p.live },
          titles: Object.fromEntries([...cards].map(([k, c]) => [k, c.title])),
        };
      }),
    ),
    reviews: await db
      .select({
        ...{ id: productReview.id, productId: productReview.productId },
        ...{ rating: productReview.rating, text: productReview.text },
        ...{ status: productReview.status, reported: productReview.reported },
      })
      .from(productReview)
      .where(or(eq(productReview.status, 'held'), eq(productReview.reported, true))),
    sales: admin ? await allSales(db) : [],
  };
}

const note = z.string().trim().max(1000).optional();
export async function decideTeacher(db: Db, id: number, raw: unknown): Promise<Result<null>> {
  const p = z.object({ to: z.enum(['approved', 'rejected', 'suspended']), note }).safeParse(raw);
  if (!p.success) return problems(p.error);
  const r = await db
    .update(teacher)
    .set({ status: p.data.to, note: p.data.note || null })
    .where(eq(teacher.id, id))
    .returning({ id: teacher.id });
  return r.length ? ok(null) : missing();
}

/** Approves the draft that was read, sends it back, or stops the sale. */
export async function decideProduct(
  db: Db,
  staffId: string,
  id: number,
  raw: unknown,
): Promise<Result<null>> {
  const p = z.object({ to: z.enum(['published', 'draft', 'archived']), note }).safeParse(raw);
  if (!p.success) return problems(p.error);
  const { to } = p.data;
  const [r] = await db
    .select({ product, userId: teacher.userId })
    .from(product)
    .innerJoin(teacher, eq(teacher.id, product.teacherId))
    .where(eq(product.id, id));
  if (!r) return missing();
  const old = r.product;
  if (to !== 'archived' && old.status !== 'review') return no(409, 'not in review');
  if (to === 'published') {
    if (r.userId === staffId) return no(403, 'teacher cannot approve own product');
    const done = complete.safeParse(old.draft);
    if (!done.success) return problems(done.error);
    const bad = await unusable(db, done.data, r.userId);
    if (bad.length) return no(400, [{ path: ['unusable'], message: bad.join(', ') }]);
    const sold = await db
      .select({ id: purchase.id })
      .from(purchase)
      .where(
        and(
          eq(purchase.productId, id),
          or(
            inArray(purchase.status, ['paid', 'disputed']),
            // someone may be paying right now: a Stripe page lives for a day
            and(
              eq(purchase.status, 'pending'),
              gt(purchase.createdAt, new Date(Date.now() - 864e5)),
            ),
          ),
        ),
      )
      .limit(1);
    const now = done.data.sections.flatMap((s) => s.exercises);
    if (sold.length && old.live?.sections.some((s) => s.exercises.some((x) => !now.includes(x))))
      return no(409, 'buyers would lose exercises');
  }
  const moved = await db
    .update(product)
    .set({
      ...{ status: to, note: p.data.note || null, updatedAt: new Date() },
      ...(to === 'published' ? { live: old.draft } : {}),
    })
    .where(and(eq(product.id, id), eq(product.updatedAt, old.updatedAt))) // not if it changed since
    .returning({ id: product.id });
  return moved.length ? ok(null) : no(409, 'changed meanwhile');
}

export async function decideReview(db: Db, id: number, raw: unknown): Promise<Result<null>> {
  const p = z.object({ keep: z.boolean() }).safeParse(raw);
  if (!p.success) return problems(p.error);
  const r = await db
    .update(productReview)
    .set({ status: p.data.keep ? 'visible' : 'removed', reported: false })
    .where(eq(productReview.id, id))
    .returning({ id: productReview.id });
  return r.length ? ok(null) : missing();
}
