import type { HttpException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { eraseAccount } from '../account/account';
import { createExercise, transitionExercise } from '../content/exercises';
import {
  listPublished,
  publicQuery,
  publishedForSubject,
  publishedVersions,
} from '../content/public';
import { exercise } from '../content/schema';
import { WriterGuard } from '../content/writer.guard';
import { seedCurriculum } from '../curriculum/seed';
import { createDb, type Db } from '../db';
import { parentLink, user } from '../identity/schema';
import { maySee, recordAttempt } from '../practice/practice';
import { hasBought, isTeacher, marketplaceOn } from './access';
import { handleWebhook } from './billing';
import * as sales from './sales';
import * as s from './schema';
import * as shop from './shop';

const val = <T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T => {
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.value;
};
const why = (r: { ok: boolean; status?: number }) => (r.ok ? 200 : r.status);
const stub = (body: unknown = { url: 'https://checkout.stripe.com/c/x', id: 're_1' }) =>
  vi.fn(async () => Response.json(body)) as unknown as typeof fetch;
const sent = (f: typeof fetch) =>
  new URLSearchParams(
    String((f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0][1].body),
  );
const event = (id: string, type: string, object: unknown) =>
  JSON.stringify({ id, type, data: { object } });

const application = {
  ...{ displayName: 'Άννα Μαθηματικός', subjects: ['math'], employment: 'freelance' },
  bio: 'Διδάσκω Μαθηματικά Προσανατολισμού εδώ και δέκα χρόνια σε τμήματα της Γ΄ Λυκείου.',
  qualifications: 'Πτυχίο Μαθηματικού ΑΠΘ',
  ...{ legalName: 'Άννα Παπαδοπούλου', afm: '090000045', ownWork: true },
};

describe('marketplace', () => {
  let db: Db;
  let subject: string;
  let own: number[]; // the teacher's exercises
  let ours: number; // one of the platform
  let packId: number;
  const pack = () => ({
    ...{ kind: 'pack', subject, title: 'Παράγωγοι σε βάθος', priceCents: 900, free: 2 },
    description: 'Πέντε απαιτητικές ασκήσεις στις παραγώγους με αναλυτικές λύσεις βήμα βήμα.',
    sections: [{ title: '', goal: '', exercises: own }],
  });
  const version = async (id: number) =>
    (await db.select().from(exercise).where(eq(exercise.id, id)))[0].currentVersionId!;
  const lastPurchase = async () => (await db.select().from(s.purchase)).at(-1)!;
  const pay = (id: string, eventId: string, intent = `pi_${id}`) =>
    handleWebhook(
      db,
      event(eventId, 'checkout.session.completed', {
        ...{ payment_status: 'paid', payment_intent: intent, metadata: { purchase: id } },
      }),
    );

  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    await seedCurriculum(db);
    subject = (await db.query.subject.findFirst())!.slug;
    application.subjects = [subject];
    const mk = (id: string, role: string, age?: number) =>
      db.insert(user).values({
        ...{ id, name: id, email: `${id}@example.com`, role, emailVerified: true },
        birthDate: age ? new Date(Date.now() - age * 365.25 * 864e5) : undefined,
      });
    await mk('anna', 'parent');
    await mk('rival', 'parent');
    await mk('kid', 'student', 16);
    await mk('adult', 'student', 20);
    await mk('late', 'student', 21);
    await mk('mama', 'parent');
    await db.insert(parentLink).values({ parentId: 'mama', studentId: 'kid' });
    const make = async (n: number, ownerId?: string) => {
      const ex = val(
        await createExercise(
          db,
          {
            ...{ slug: `m-${n}`, title: `Άσκηση ${n}`, subject, difficulty: 3, tags: [] },
            objectiveIds: [],
            body: {
              blocks: [{ type: 'part', label: 'a', prompt: 'p', answerRef: 'a' }],
              answers: { a: { kind: 'true_false', correct: true } },
            },
            solution: { steps: [{ markdown: 'x' }] },
          },
          ownerId ?? 'writer',
          ownerId,
        ),
      ) as { id: number };
      val(await transitionExercise(db, ex.id, { to: 'review' }, 'writer'));
      val(await transitionExercise(db, ex.id, { to: 'published' }, 'boss'));
      return ex.id;
    };
    ours = await make(0);
    own = [];
    for (let n = 1; n <= 5; n++) own.push(await make(n, 'anna'));
  });
  afterEach(() => vi.unstubAllEnvs());

  it('is off in production until it is turned on', () => {
    expect(marketplaceOn({ NODE_ENV: 'production' })).toBe(false);
    expect(marketplaceOn({ NODE_ENV: 'production', MARKETPLACE: 'on' })).toBe(true);
    expect(marketplaceOn({ NODE_ENV: 'test', MARKETPLACE: 'off' })).toBe(false);
  });

  it('a teacher applies with a real tax number and waits for an administrator', async () => {
    expect(shop.validAfm('090000045')).toBe(true);
    expect(shop.validAfm('090000046')).toBe(false);
    const apply = (who: string, change = {}) =>
      shop.applyAsTeacher(db, who, { ...application, ...change });
    expect(why(await apply('kid'))).toBe(403);
    expect(why(await apply('anna', { afm: '123456789' }))).toBe(400);
    expect(why(await apply('anna', { ownWork: false }))).toBe(400);
    val(await apply('anna'));
    expect(await isTeacher(db, 'anna')).toBe(false);
    expect(why(await shop.saveProduct(db, 'anna', null, pack()))).toBe(403);
    val(await shop.decideTeacher(db, 1, { to: 'approved' }));
    expect(await isTeacher(db, 'anna')).toBe(true);
    // approval stays when the public text changes, and the checked data does not move
    val(await apply('anna', { afm: '094014201', displayName: 'Άννα Π.' }));
    const [t] = await db.select().from(s.teacher);
    expect(t).toMatchObject({ status: 'approved', afm: '090000045', displayName: 'Άννα Π.' });
    expect(why(await apply('anna', { bio: `${application.bio} Πάρε με στο 6971234567` }))).toBe(
      400,
    );
  });

  it('a product goes on sale only after staff approve it', async () => {
    packId = val(await shop.saveProduct(db, 'anna', null, pack())).id;
    const review = () => shop.moveProduct(db, 'anna', packId, { to: 'review' });
    val(
      await shop.saveProduct(db, 'anna', packId, {
        ...pack(),
        sections: [{ title: '', goal: '', exercises: own.slice(0, 3) }],
      }),
    );
    expect(why(await review())).toBe(400); // too few exercises
    expect(why(await shop.saveProduct(db, 'rival', packId, pack()))).toBe(403);
    val(await shop.saveProduct(db, 'anna', packId, pack()));
    val(await review());
    expect(await shop.shop(db, { sort: 'new' })).toEqual([]);
    expect(await shop.productPage(db, packId)).toBeNull();
    expect(why(await shop.decideProduct(db, 'anna', packId, { to: 'published' }))).toBe(403);
    val(await shop.decideProduct(db, 'boss', packId, { to: 'published' }));
    expect(await shop.shop(db, { sort: 'new', q: 'ΠΑΡΑΓΩΓΟΙ' })).toHaveLength(1);
    expect(await shop.shop(db, { sort: 'new', kind: 'roadmap' })).toEqual([]);
  });

  it('a product cannot hold the exercises of another teacher', async () => {
    val(await shop.applyAsTeacher(db, 'rival', application));
    val(await shop.decideTeacher(db, 2, { to: 'approved' }));
    const { id } = val(await shop.saveProduct(db, 'rival', null, pack()));
    expect(why(await shop.moveProduct(db, 'rival', id, { to: 'review' }))).toBe(400);
  });

  it('the exercises are in no public list and open only as samples', async () => {
    const list = await listPublished(db, publicQuery.parse({}));
    expect(list.items.map((e) => e.id)).toEqual([ours]);
    expect((await publishedForSubject(db, subject)).map((e) => e.id)).toEqual([ours]);
    expect([...(await publishedVersions(db)).values()].map((e) => e.id)).toEqual([ours]);
    expect(await maySee(db, undefined, { id: own[0] })).toBe(true); // sample
    expect(await maySee(db, 'kid', { id: own[2] })).toBe(false);
    expect(await maySee(db, 'anna', { id: own[2] })).toBe(true);
    const attempt = {
      ...{ idempotencyKey: 'k', exerciseVersionId: await version(own[2]), timeSpentMs: 1 },
      ...{ hintsUsed: 0, stepsRevealed: 0, answer: { type: 'true_false', value: 'Σωστό' } },
    };
    await expect(recordAttempt(db, 'kid', attempt)).rejects.toThrow();
    const page = await shop.productPage(db, packId, 'kid');
    expect(page!.sections[0].exercises.map((e) => e.open)).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
    vi.stubEnv('MARKETPLACE', 'off');
    expect(await maySee(db, undefined, { id: own[0] })).toBe(false);
  });

  it('the editor lets a teacher into their own exercises only, and never publish', async () => {
    const go = (who: string, params: object = {}, body: object = {}, role = 'parent') => {
      const req = { headers: {}, params, body } as { ownerId?: string };
      const auth = { api: { getSession: async () => ({ user: { id: who, role } }) } } as never;
      const ctx = { switchToHttp: () => ({ getRequest: () => req }) } as never;
      return new WriterGuard(auth, db).canActivate(ctx).then(
        () => req.ownerId ?? 'staff',
        (e: HttpException) => e.getStatus(),
      );
    };
    expect(await go('mama')).toBe(403);
    expect(await go('boss', { id: own[0] }, {}, 'author')).toBe('staff');
    expect(await go('anna')).toBe('anna');
    expect(await go('anna', { id: own[0] })).toBe('anna');
    expect(await go('rival', { id: own[0] })).toBe(404);
    expect(await go('anna', { id: ours })).toBe(404);
    expect(await go('anna', { id: own[0] }, { to: 'published' })).toBe(403);
    expect(await go('anna', { id: own[0] }, { to: 'archived' })).toBe(409);
  });

  it('a minor asks, the parent pays once, and a repeated event credits nobody twice', async () => {
    const fails = (code: string, by: string, forWhom = 'kid') =>
      expect(sales.buy(db, by, forWhom, packId, stub())).rejects.toMatchObject({ code });
    await fails('MINOR_CANNOT_PAY', 'kid');
    await fails('NOT_PARENT_OF_STUDENT', 'rival');
    await fails('CHOOSE_CHILD', 'mama', 'mama');
    await fails('TEACHER_NOT_READY', 'mama');
    await db.update(s.teacher).set({ payouts: true, stripeAccount: 'acct_1' });

    const mails: string[] = [];
    const mail = async (to: string) => void mails.push(to);
    await sales.askParent(db, 'kid', packId, mail);
    await sales.askParent(db, 'kid', packId, mail);
    expect(mails).toEqual(['mama@example.com']);
    expect((await sales.myPurchases(db, 'mama')).requests).toMatchObject([
      { child: 'kid', studentId: 'kid', priceCents: 900 },
    ]);

    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test');
    const f = stub();
    await sales.buy(db, 'mama', 'kid', packId, f);
    const form = sent(f);
    expect(form.get('line_items[0][price_data][unit_amount]')).toBe('900');
    expect(form.get('payment_intent_data[application_fee_amount]')).toBe('225');
    const p = await lastPurchase();
    expect(form.get('metadata[purchase]')).toBe(p.id);
    expect(await hasBought(db, 'kid', own[2])).toBe(false); // not paid yet

    expect(await pay(p.id, 'evt_1')).toEqual({ handled: true });
    expect(await pay(p.id, 'evt_1')).toEqual({ handled: false });
    expect(await pay(p.id, 'evt_2')).toEqual({ handled: false }); // same payment, another event
    const lines = await db.select().from(s.ledger).where(eq(s.ledger.purchaseId, p.id));
    expect(lines).toHaveLength(3);
    expect(lines.reduce((n, l) => n + l.amountCents, 0)).toBe(0);
    expect(lines.find((l) => l.account === 'teacher')!.amountCents).toBe(675);

    expect(await maySee(db, 'kid', { id: own[2] })).toBe(true);
    expect(await maySee(db, 'mama', { id: own[2] })).toBe(false);
    expect((await sales.myPurchases(db, 'mama')).requests).toEqual([]);
    await fails('ALREADY_BOUGHT', 'mama');
  });

  it('money back closes the exercises and reverses the ledger; not after trying them', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test');
    const p = await lastPurchase();
    const back = (by: string, now = new Date()) =>
      sales.refundPurchase(db, by, p.id, { fetchFn: stub(), now });
    await expect(back('kid')).rejects.toMatchObject({ status: 404 });
    await expect(back('mama', new Date(Date.now() + 15 * 864e5))).rejects.toMatchObject({
      code: 'NOT_REFUNDABLE',
    });
    await back('mama');
    const refunded = { payment_intent: `pi_${p.id}`, refunded: true };
    await handleWebhook(db, event('evt_3', 'charge.refunded', refunded));
    await handleWebhook(db, event('evt_4', 'charge.refunded', refunded));
    expect(await maySee(db, 'kid', { id: own[2] })).toBe(false);
    const lines = await db.select().from(s.ledger).where(eq(s.ledger.purchaseId, p.id));
    expect(lines).toHaveLength(6);
    for (const a of ['buyer', 'teacher', 'platform'])
      expect(
        lines.filter((l) => l.account === a).reduce((n, l) => n + l.amountCents, 0),
      ).toBeCloseTo(0);

    await sales.buy(db, 'adult', 'adult', packId, stub());
    const q = await lastPurchase();
    await pay(q.id, 'evt_5');
    await recordAttempt(db, 'adult', {
      ...{ idempotencyKey: 'k', exerciseVersionId: await version(own[2]), timeSpentMs: 1 },
      ...{ hintsUsed: 0, stepsRevealed: 0, answer: { type: 'true_false', value: 'Σωστό' } },
    });
    await expect(
      sales.refundPurchase(db, 'adult', q.id, { fetchFn: stub() }),
    ).rejects.toMatchObject({ code: 'NOT_REFUNDABLE' });
  });

  it('a dispute stops access until the bank decides', async () => {
    const q = await lastPurchase();
    const d = (status: string) => ({ payment_intent: `pi_${q.id}`, status });
    await handleWebhook(db, event('evt_6', 'charge.dispute.created', d('needs_response')));
    expect(await hasBought(db, 'adult', own[2])).toBe(false);
    await handleWebhook(db, event('evt_7', 'charge.dispute.closed', d('won')));
    expect(await hasBought(db, 'adult', own[2])).toBe(true);
  });

  it('only buyers rate, and staff see doubtful text first', async () => {
    const rate = (who: string, text: string) => shop.review(db, who, packId, { rating: 4, text });
    expect(why(await rate('kid', 'Καλό'))).toBe(403); // got the money back
    expect(why(await rate('adult', 'Πάρε με 6971234567'))).toBe(400);
    expect(val(await rate('adult', 'Πολύ καλές λύσεις'))).toEqual({ held: false });
    expect((await shop.shop(db, { sort: 'rating' }))[0]).toMatchObject({ rating: 4, reviews: 1 });
    const [{ id }] = (await shop.productPage(db, packId))!.comments;
    val(await shop.reportReview(db, id));
    expect((await shop.deskOf(db, false)).reviews).toHaveLength(1);
    val(await shop.decideReview(db, id, { keep: false }));
    expect(val(await rate('adult', 'Πολύ καλές λύσεις'))).toEqual({ held: true });
  });

  it('buyers never lose exercises, also when the product stops', async () => {
    const less = {
      ...pack(),
      sections: [{ title: '', goal: '', exercises: [...own.slice(1), ours] }],
    };
    val(await shop.saveProduct(db, 'anna', packId, less));
    val(await shop.moveProduct(db, 'anna', packId, { to: 'review' }));
    expect(why(await shop.decideProduct(db, 'boss', packId, { to: 'published' }))).toBe(409);
    val(await shop.decideProduct(db, 'boss', packId, { to: 'archived' }));
    expect(await shop.productPage(db, packId)).toBeNull();
    expect(await shop.productPage(db, packId, 'adult')).toMatchObject({ onSale: false });
    expect(await maySee(db, 'adult', { id: own[3] })).toBe(true);
    expect(await maySee(db, 'late', { id: own[0] })).toBe(false); // no sample any more
  });

  it('gives staff without the administrator role no tax numbers or sales', async () => {
    const desk = await shop.deskOf(db, false);
    expect([desk.teachers, desk.sales]).toEqual([[], []]);
    const [row] = await sales.yearlyIncome(db, new Date().getUTCFullYear());
    expect(row).toMatchObject({ afm: '090000045', sales: 2, teacherCents: 675 });
  });

  it('erasure keeps the sale but not the people', async () => {
    await eraseAccount(db, 'adult', stub());
    await eraseAccount(db, 'anna', stub());
    const rows = JSON.stringify([
      await db.select().from(s.purchase),
      await db.select().from(s.productReview),
      await db.select().from(exercise),
    ]);
    expect(rows).not.toMatch(/"(adult|anna)"/);
    const [t] = await db.select().from(s.teacher).where(eq(s.teacher.id, 1));
    expect(t).toMatchObject({ displayName: '-', status: 'suspended', afm: '090000045' });
  });
});
