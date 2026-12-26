import { and, eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { media } from '../content/schema';
import { seedDevContent } from '../content/seed';
import { seedCurriculum } from '../curriculum/seed';
import { createDb, type Db } from '../db';
import { user } from '../identity/schema';
import { eraseUser } from './erase';
import { jpegSize, storeImage, stripJpeg } from './images';
import {
  befriend,
  conversation,
  enter,
  friends,
  inbox,
  me as whoAmI,
  memberPage,
  notices,
  saveProfile,
  sendMessage,
  setBlock,
  type Me,
} from './members';
import {
  appeal,
  auditTrail,
  decide,
  decisions,
  pardon,
  queue,
  reportChat,
  reportContent,
} from './moderation';
import {
  accept,
  ask,
  createGroup,
  group,
  groups,
  invite,
  joinGroup,
  leaveGroup,
  removeOwn,
  reply,
  setVote,
  thread,
  threads,
} from './posts';
import { addDevice, dropDevice, isQuiet, outsideOf, saveOutside, sendOutside } from './outside';
import { communityMode, RULES } from './rules';
import * as s from './schema';

const base = {
  ...{ avatar: 'pi-sun', subjects: ['math'], acceptRules: true },
  ...{ showClass: true, showSubjects: true, showBadges: true, showRating: true },
};
const why = (r: { ok: boolean; error?: unknown }) => (r.ok ? 'ok' : r.error);
function val<T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.value;
}
const jpeg = (extra: Buffer[] = []) =>
  Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    ...extra,
    // frame header: 2 x 3 pixels, then the scan
    Buffer.from([0xff, 0xc0, 0, 11, 8, 0, 3, 0, 2, 1, 1, 0x11, 0]),
    Buffer.from([0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9]),
  ]);

describe('community', () => {
  let db: Db;
  const now = new Date();
  const year = now.getFullYear();
  const person = (id: string, over: Partial<typeof user.$inferInsert> = {}) =>
    db.insert(user).values({
      ...{ id, name: `${id} Παπαδοπούλου`, email: `${id}@x.example`, schoolClass: 'C' },
      ...{ birthDate: new Date(`${year - 17}-01-01`), ...over },
    });
  /** A member past the first days. */
  const member = async (id: string, over: Partial<typeof user.$inferInsert> = {}): Promise<Me> => {
    await person(id, over);
    val(await saveProfile(db, id, { ...base, nickname: id }));
    await db
      .update(s.profile)
      .set({ createdAt: new Date(+now - 30 * 864e5) })
      .where(eq(s.profile.userId, id));
    return val(await enter(db, id));
  };
  const befriended = async (a: Me, b: Me) => {
    val(await befriend(db, a, b.nickname));
    expect(val(await befriend(db, b, a.nickname))).toBe('friends');
  };
  const question = { title: 'Μια ερώτηση για όρια', body: 'Γιατί $x\\to 0$;', subject: 'math' };
  let maria: Me, nikos: Me, eleni: Me, mod: Me, teacher: Me;

  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    await seedCurriculum(db);
    await seedDevContent(db);
    maria = await member('maria');
    nikos = await member('nikos');
    eleni = await member('eleni');
    mod = await member('mod', { role: 'moderator', birthDate: null });
    teacher = await member('teacher', { role: 'author', birthDate: null });
  });
  beforeEach(() => void vi.unstubAllEnvs());

  it('is off in production until someone turns it on, and beta needs a code', async () => {
    const mode = (env: Record<string, string>) => communityMode(env as NodeJS.ProcessEnv);
    expect(mode({ NODE_ENV: 'production' })).toBe('off');
    expect(mode({ NODE_ENV: 'production', COMMUNITY: 'yes' })).toBe('off');
    expect(mode({ COMMUNITY: 'beta' })).toBe('off');
    vi.stubEnv('COMMUNITY', 'off');
    expect(why(await enter(db, 'maria'))).toBe('off');
    vi.stubEnv('COMMUNITY', 'beta');
    vi.stubEnv('COMMUNITY_BETA_CODE', 'first-class');
    await person('late');
    const join = { ...base, nickname: 'late' };
    expect(why(await saveProfile(db, 'late', join))).toMatchObject({
      fieldErrors: { betaCode: ['wrong'] },
    });
    expect((await saveProfile(db, 'late', { ...join, betaCode: 'first-class' })).ok).toBe(true);
  });

  it('lets in students of 15 and older with settled consent, and staff, nobody else', async () => {
    const birthday = new Date(Date.UTC(year - 15, now.getUTCMonth(), now.getUTCDate()));
    await person('fifteen', { birthDate: birthday });
    await person('younger', { birthDate: new Date(+birthday + 864e5) });
    await person('nodate', { birthDate: null });
    await person('waiting', { consentStatus: 'pending' });
    await person('parent', { role: 'parent' });
    const state = async (id: string) => (await whoAmI(db, id)).state;
    expect(await state('fifteen')).toBe('join');
    expect(await state('younger')).toBe('age');
    expect(await state('nodate')).toBe('age');
    expect(await state('waiting')).toBe('consent');
    expect(await state('parent')).toBe('role');
    expect(await state('nobody')).toBe('role');
    expect(why(await saveProfile(db, 'younger', { ...base, nickname: 'younger' }))).toBe('age');
    expect(await whoAmI(db, 'maria')).toMatchObject({ state: 'ok', student: true, mod: false });
    expect(await whoAmI(db, 'mod')).toMatchObject({ state: 'ok', student: false, mod: true });
  });

  it('checks nicknames: free, clean, not the surname', async () => {
    await person('nick');
    const err = async (nickname: string, over = {}) => {
      const r = await saveProfile(db, 'nick', { ...base, nickname, ...over });
      return r.ok ? 'ok' : (r.error as { fieldErrors: Record<string, string[]> }).fieldErrors;
    };
    expect(await err('MARIA')).toEqual({ nickname: ['taken'] });
    expect(await err('nick_παπαδοπουλου')).toEqual({ nickname: ['realName'] });
    expect(await err('ma1akas')).toEqual({ nickname: ['text'] });
    expect(await err('x_malakas_x')).toEqual({ nickname: ['text'] });
    expect(await err('n6912345678')).toEqual({ nickname: ['text'] });
    expect(await err('a b')).toHaveProperty('nickname');
    expect(await err('good', { acceptRules: undefined })).toHaveProperty('acceptRules');
    expect(await err('good', { subjects: ['astrology'] })).toHaveProperty('subjects');
    expect(await err('good')).toBe('ok');
    const page = val(await memberPage(db, maria, 'good'));
    expect(page).toMatchObject({ schoolClass: 'C', subjects: ['math'], relation: 'none' });
    expect(JSON.stringify(page)).not.toMatch(/Παπαδοπούλου|x\.example|userId/);
  });

  it('blocks contact details and insults, holds doubtful text for a moderator', async () => {
    const post = (body: string) => ask(db, maria, { ...question, body });
    expect(why(await post('Πάρε με 6912345678'))).toEqual({ text: ['phone'] });
    expect(why(await post('re malaka'))).toEqual({ text: ['insult'] });
    expect(why(await ask(db, maria, { ...question, title: 'Είσαι μαλάκας' }))).toBeTypeOf('object');
    const held = val(await post('Στείλε μου στο insta'));
    expect(held.held).toEqual(['handle']);
    // its writer sees it, others do not
    expect(val(await thread(db, maria, held.id)).held).toBe(true);
    expect(why(await thread(db, nikos, held.id))).toBe('not found');
    const listed = val(await threads(db, nikos, { subject: 'math' })).items;
    expect(listed.some((t) => t.id === held.id)).toBe(false);
    const [first] = val(await queue(db, mod));
    expect(first).toMatchObject({ kind: 'post', hidden: true, author: { nickname: 'maria' } });
    expect(why(await decide(db, mod, first.id, { decision: 'keep' }))).toBe('ok');
    expect(val(await thread(db, nikos, held.id)).held).toBe(false);
    expect((await notices(db, maria))[0].kind).toBe('approved');
  });

  it('runs questions: subject and chapter are checked, answers, votes, the accepted one first', async () => {
    expect(why(await ask(db, maria, { ...question, subject: 'magic' }))).toBeTypeOf('object');
    expect(why(await ask(db, maria, { ...question, chapter: 99999 }))).toBeTypeOf('object');
    expect(why(await ask(db, maria, { ...question, subject: undefined }))).toBeTypeOf('object');
    const { id } = val(await ask(db, maria, { ...question, exercise: 1, title: 'Βήμα τρία' }));
    expect(val(await threads(db, nikos, { exercise: 1 })).items.map((t) => t.id)).toEqual([id]);
    expect(val(await threads(db, nikos, { q: 'βημα ΤΡΙΑ' })).items.map((t) => t.id)).toEqual([id]);
    expect(val(await threads(db, nikos, { q: '%' })).items).toEqual([]);
    const a = val(await reply(db, nikos, id, { body: 'Με παράγωγο.' })).id;
    const b = val(await reply(db, eleni, id, { body: 'Με όριο.' })).id;
    expect(why(await reply(db, eleni, a, { body: 'Σε απάντηση δεν απαντάς.' }))).toBe('not found');
    expect(why(await setVote(db, nikos, a, true))).toBe('own');
    await setVote(db, maria, b, true);
    await setVote(db, maria, b, true);
    let t = val(await thread(db, maria, id));
    expect(t.replies.map((r) => [r.id, r.votes, r.voted])).toEqual([
      [b, 1, true],
      [a, 0, false],
    ]);
    expect(why(await accept(db, nikos, a))).toBe('own');
    val(await accept(db, maria, a));
    t = val(await thread(db, maria, id));
    expect([t.acceptedId, t.replies[0].id]).toEqual([a, a]);
    expect((await notices(db, maria)).filter((n) => n.kind === 'reply')).toHaveLength(2);
    expect((await notices(db, nikos))[0]).toMatchObject({
      ...{ kind: 'accepted_answer', from: 'maria', data: { thread: id } },
    });
    // the question keeps the answers of others when its writer takes it back
    val(await removeOwn(db, nikos, a));
    val(await removeOwn(db, maria, id));
    t = val(await thread(db, eleni, id));
    expect([t.title, t.author, t.acceptedId, t.replies.length]).toEqual(['', null, null, 1]);
    expect(why(await removeOwn(db, maria, b))).toBe('not found');
  });

  it('lets only two student friends write to each other', async () => {
    const hi = { body: 'Γεια, διαβάζουμε μαζί;' };
    expect(why(await sendMessage(db, maria, 'nikos', hi))).toBe('friends');
    expect(why(await sendMessage(db, teacher, 'maria', hi))).toBe('students');
    expect(why(await sendMessage(db, maria, 'teacher', hi))).toBe('students');
    expect(why(await befriend(db, teacher, 'maria'))).toBe('students');
    expect(why(await befriend(db, maria, 'teacher'))).toBe('students');
    // even a friendship that got into the table some other way opens nothing for staff
    await db.insert(s.friendship).values({ fromId: 'teacher', toId: 'maria', accepted: true });
    expect(why(await sendMessage(db, teacher, 'maria', hi))).toBe('students');
    await db.delete(s.friendship).where(eq(s.friendship.fromId, 'teacher'));

    expect(val(await befriend(db, maria, 'nikos'))).toBe('sent');
    expect(why(await sendMessage(db, maria, 'nikos', hi))).toBe('friends');
    expect((await friends(db, nikos)).received.map((f) => f.nickname)).toEqual(['maria']);
    expect(val(await befriend(db, nikos, 'maria'))).toBe('friends');
    val(await sendMessage(db, maria, 'nikos', hi));
    val(await sendMessage(db, maria, 'nikos', { body: 'Αύριο;' }));
    expect(why(await sendMessage(db, maria, 'nikos', { body: '6912345678' }))).toEqual({
      text: ['phone'],
    });
    expect(why(await sendMessage(db, maria, 'nikos', { body: 'έλα στο discord' }))).toEqual({
      text: ['handle'],
    });
    expect((await inbox(db, nikos))[0]).toMatchObject({ nickname: 'maria', unread: 2 });
    expect((await notices(db, nikos)).filter((n) => n.kind === 'message')).toHaveLength(1);
    const talk = val(await conversation(db, nikos, 'maria', 0));
    expect(talk.map((m) => [m.mine, m.body])).toEqual([
      [false, hi.body],
      [false, 'Αύριο;'],
    ]);
    expect((await inbox(db, nikos))[0].unread).toBe(0);
    expect(val(await conversation(db, nikos, 'maria', talk[1].id))).toEqual([]);
    expect(why(await conversation(db, eleni, 'maria', 0))).toBe('friends');
  });

  it('delivers a cry for help and shows it to moderators first', async () => {
    const r = val(await sendMessage(db, maria, 'nikos', { body: 'Θέλω να πεθάνω' }));
    expect(r.distress).toBe(true);
    const [first] = val(await queue(db, mod));
    expect(first).toMatchObject({ kind: 'message', reports: [{ reason: 'distress' }] });
    val(await decide(db, mod, first.id, { decision: 'keep' }));
    expect(why(await queue(db, maria))).toBe('moderators');
  });

  it('a block ends the friendship and hides both ways', async () => {
    const [ann, bob] = [await member('ann'), await member('bob')];
    await befriended(ann, bob);
    const { id } = val(await ask(db, bob, question));
    val(await setBlock(db, ann, 'bob', true));
    expect(why(await sendMessage(db, bob, 'ann', { body: 'Γιατί;' }))).toBe('friends');
    expect(why(await befriend(db, bob, 'ann'))).toBe('not found');
    expect(why(await memberPage(db, bob, 'ann'))).toBe('not found');
    expect(val(await memberPage(db, ann, 'bob')).blocked).toBe(true);
    const seen = val(await threads(db, ann, { subject: 'math' })).items;
    expect(seen.some((t) => t.id === id)).toBe(false);
    expect(why(await reply(db, ann, id, { body: 'Λοιπόν.' }))).toBe('blocked');
  });

  it('is careful with new members', async () => {
    await person('newbie');
    val(await saveProfile(db, 'newbie', { ...base, nickname: 'newbie' }));
    const newbie = val(await enter(db, 'newbie'));
    expect(newbie.fresh).toBe(true);
    await befriended(newbie, maria);
    expect(why(await sendMessage(db, newbie, 'maria', { body: 'Γεια' }))).toBe('fresh');
    val(await sendMessage(db, maria, 'newbie', { body: 'Γεια σου' }));
    val(await sendMessage(db, newbie, 'maria', { body: 'Γεια' }));
    const image = val({ ok: true, value: (await storeImage(db, jpeg()))! }).id;
    expect(why(await ask(db, newbie, { ...question, image }))).toBe('fresh');
    for (let i = 0; i < RULES.posts[2]; i++) val(await ask(db, newbie, question));
    expect(why(await ask(db, newbie, question))).toBe('limit');
  });

  it('keeps groups closed: by code, up to 30, staff only in their own', async () => {
    expect(why(await createGroup(db, maria, { name: 'Οι μαλάκες' }))).toBeTypeOf('object');
    const { id } = val(await createGroup(db, maria, { name: 'Θετικές σπουδές' }));
    const { code } = val(await group(db, maria, id));
    expect(why(await group(db, nikos, id))).toBe('not found');
    expect(why(await joinGroup(db, nikos, { code: 'AAAAAAAA' }))).toBe('not found');
    expect(why(await joinGroup(db, teacher, { code }))).toBe('students');
    val(await joinGroup(db, nikos, { code: code.toLowerCase() }));
    val(await joinGroup(db, nikos, { code }));
    expect(await groups(db, nikos)).toEqual([{ id, name: 'Θετικές σπουδές', members: 2 }]);

    const t = val(await ask(db, nikos, { title: 'Για την ομάδα', body: 'Πότε;', group: id }));
    expect(why(await thread(db, eleni, t.id))).toBe('not found');
    expect(why(await threads(db, eleni, { group: id }))).toBe('not found');
    expect(why(await reply(db, eleni, t.id, { body: 'Τώρα.' }))).toBe('not found');
    expect(
      why(await reportContent(db, eleni, { kind: 'post', target: `${t.id}`, reason: 'spam' })),
    ).toBe('not found');
    expect(
      val(await threads(db, maria, { subject: 'math' })).items.every((x) => x.id !== t.id),
    ).toBe(true);

    expect(why(await invite(db, eleni, { game: 'escape', code: 'ABC234', group: id }))).toBe(
      'not found',
    );
    expect(val(await invite(db, maria, { game: 'escape', code: 'ABC234', group: id })).sent).toBe(
      1,
    );
    expect((await notices(db, nikos))[0]).toMatchObject({
      ...{ kind: 'invite', from: 'maria', data: { game: 'escape', code: 'ABC234' } },
    });
    expect(why(await invite(db, maria, { game: 'battle', code: 'ABC234', friend: 'eleni' }))).toBe(
      'friends',
    );

    expect(why(await leaveGroup(db, nikos, id, 'maria'))).toBe('owner');
    val(await leaveGroup(db, maria, id, 'nikos'));
    expect(why(await joinGroup(db, nikos, { code }))).toBe('not found'); // the code has changed

    const fresh = val(await group(db, maria, id)).code;
    await db
      .insert(s.groupMember)
      .values(
        Array.from({ length: RULES.groupSize - 1 }, (_, i) => ({ groupId: id, userId: `m${i}` })),
      );
    expect(why(await joinGroup(db, nikos, { code: fresh }))).toBe('full');

    const own = val(await createGroup(db, teacher, { name: 'Τμήμα Γ1' }));
    val(await joinGroup(db, nikos, val(await group(db, teacher, own.id))));
    val(await leaveGroup(db, teacher, own.id));
    expect(val(await group(db, nikos, own.id)).owner).toBe(true);
    val(await leaveGroup(db, nikos, own.id));
    expect(await db.select().from(s.studyGroup).where(eq(s.studyGroup.id, own.id))).toEqual([]);
  });

  it('sends notices outside the app only as asked: by topic, once, outside quiet hours', async () => {
    expect([23, 3, 8, 21].map((h) => isQuiet(22, 8, h))).toEqual([true, true, false, false]);
    expect([13, 14, 16].map((h) => isQuiet(14, 16, h))).toEqual([false, true, false]);
    expect(isQuiet(9, 9, 9)).toBe(false);

    const omi = await member('omi');
    await db.update(user).set({ emailVerified: true }).where(eq(user.id, 'omi'));
    const mails: string[] = [];
    const pushes: string[] = [];
    let answer: 'sent' | 'gone' = 'sent';
    const day = (h: number, minute = 0) => new Date(Date.UTC(2027, 0, 15, h, minute)); // Greece is 2 hours ahead
    const round = (at: Date) =>
      sendOutside(
        db,
        {
          email: async (to, _, text) => void mails.push(`${to} ${text}`),
          push: async (_, body) => (pushes.push(body), answer),
        },
        at,
      );
    const notice = (kind: string, at: Date) =>
      db.insert(s.notification).values({ userId: 'omi', kind, fromId: 'maria', createdAt: at });

    await notice('message', day(8));
    await round(day(8, 5));
    expect(await outsideOf(db, omi)).toMatchObject({ push: [], email: [], quietFrom: 22 });
    const prefs = { push: ['messages'], email: ['messages', 'friends'], quietFrom: 22, quietTo: 8 };
    expect((await saveOutside(db, omi, { ...prefs, push: ['all'] })).ok).toBe(false);
    val(await saveOutside(db, omi, prefs, day(9)));
    const device = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/x',
      keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) },
    };
    for (const url of ['http://fcm.googleapis.com/x', 'https://localhost/x', 'https://a.gr/x'])
      expect((await addDevice(db, omi, { ...device, endpoint: url })).ok).toBe(false);
    val(await addDevice(db, omi, device));
    await round(day(9, 5));
    expect([mails, pushes]).toEqual([[], []]); // the old notice is from before

    await notice('message', day(10));
    await notice('reply', day(10));
    await round(day(10)); // a moment to read it in the app
    expect(mails).toHaveLength(0);
    await Promise.all([round(day(10, 5)), round(day(10, 5))]);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatch(/μήνυμα/);
    expect(mails[0]).not.toMatch(/maria|απάντηση/);
    expect(pushes).toHaveLength(1);

    answer = 'gone';
    await notice('message', day(10, 10));
    await round(day(10, 15));
    expect(mails).toHaveLength(1); // one email an hour
    expect(pushes).toHaveLength(2);
    expect(await db.select().from(s.pushDevice)).toHaveLength(0);

    await notice('friend_request', day(20, 30)); // half past ten in the evening
    await round(day(21));
    expect(mails).toHaveLength(1);
    await round(new Date(+day(6, 5) + 864e5));
    expect(mails).toHaveLength(2);
    val(await addDevice(db, omi, device));
    val(await dropDevice(db, maria, device)); // not Maria's
    await eraseUser(db, 'omi');
    expect(await db.select().from(s.pushDevice)).toHaveLength(0);
    expect(await db.select().from(s.outsidePrefs)).toHaveLength(0);
  });

  it('takes a line of an escape-room chat into the same queue', async () => {
    await member('ivi');
    const line = { target: 'run:1', author: 'ivi', reason: 'insult', note: '', quote: 'Μια φράση' };
    expect(why(await reportChat(db, { ...line, reporter: 'nobody' }))).toBe('role');
    expect(why(await reportChat(db, { ...line, reporter: 'ivi' }))).toBe('own');
    for (let i = 0; i < 2; i++) val(await reportChat(db, { ...line, reporter: 'maria' }));
    const item = val(await queue(db, mod)).find((x) => x.author?.nickname === 'ivi')!;
    expect(item).toMatchObject({ kind: 'chat', quote: 'Μια φράση', thread: null });
    expect(item.reports).toHaveLength(1);
    val(await decide(db, mod, item.id, { decision: 'strike' }));
    expect((await decisions(db, 'ivi'))[0]).toMatchObject({ kind: 'chat', decision: 'strike' });
  });

  it('hides a post after three reports; strikes grow into a mute and a ban; an objection undoes them', async () => {
    const zed = await member('zed');
    const offend = async () => {
      const { id } = val(await ask(db, zed, question));
      for (const m of [maria, nikos, nikos]) {
        val(await reportContent(db, m, { kind: 'post', target: `${id}`, reason: 'insult' }));
      }
      expect(val(await thread(db, maria, id)).held).toBe(false);
      val(await reportContent(db, eleni, { kind: 'post', target: `${id}`, reason: 'spam' }));
      expect(why(await thread(db, maria, id))).toBe('not found');
      const item = val(await queue(db, mod)).find((x) => x.author?.nickname === 'zed')!;
      expect(item.reports).toHaveLength(3);
      return { post: id, report: item.id, strikes: item.strikes };
    };
    const { id: own } = val(await ask(db, zed, question));
    expect(
      why(await reportContent(db, zed, { kind: 'post', target: `${own}`, reason: 'spam' })),
    ).toBe('own');
    const first = await offend();
    expect(why(await decide(db, maria, first.report, { decision: 'strike' }))).toBe('moderators');
    val(await decide(db, mod, first.report, { decision: 'strike' }));
    expect(why(await decide(db, mod, first.report, { decision: 'keep' }))).toBe('decided');
    expect((await notices(db, zed))[0].kind).toBe('strike');
    expect((await notices(db, eleni))[0]).toMatchObject({
      kind: 'report_closed',
      data: { kept: 0 },
    });

    const second = await offend();
    expect(second.strikes).toBe(1);
    val(await decide(db, mod, second.report, { decision: 'strike' }));
    const muted = val(await enter(db, 'zed'));
    expect(+muted.mutedUntil! - Date.now()).toBeGreaterThan((RULES.muteDays - 1) * 864e5);
    expect(why(await ask(db, muted, question))).toBe('muted');
    expect((await threads(db, muted, {})).ok).toBe(true); // reading goes on
    expect(val(await enter(db, 'zed', new Date(+now + 8 * 864e5))).mutedUntil).toBeNull();

    const third = await offend();
    val(await decide(db, mod, third.report, { decision: 'strike' }));
    expect(why(await enter(db, 'zed'))).toBe('banned');
    expect(await whoAmI(db, 'zed')).toMatchObject({ state: 'banned', reportId: third.report });
    expect(why(await saveProfile(db, 'zed', { ...base, nickname: 'zed2' }))).toBe('banned');

    // a banned member still sees the reason and can object, once
    const mine = await decisions(db, 'zed');
    expect(mine.map((d) => [d.id, d.appeal])).toEqual(
      [third, second, first].map((x) => [x.report, null]),
    );
    expect(why(await appeal(db, 'maria', { report: third.report, note: 'x' }))).toBe('not found');
    val(await appeal(db, 'zed', { report: third.report, note: 'Ήταν αστείο.' }));
    expect(why(await appeal(db, 'zed', { report: third.report, note: 'x' }))).toBe('appealed');
    const objection = val(await queue(db, mod)).find((x) => x.reports[0].reason === 'appeal')!;
    val(await decide(db, mod, objection.id, { decision: 'keep' }));
    expect((await enter(db, 'zed')).ok).toBe(true);
    expect(val(await thread(db, maria, third.post)).held).toBe(false);
    expect((await decisions(db, 'zed'))[0].appeal).toBe('won');

    // a failed objection costs nothing more
    val(await appeal(db, 'zed', { report: second.report, note: 'Κι αυτό.' }));
    const again = val(await queue(db, mod)).find((x) => x.reports[0].reason === 'appeal')!;
    val(await decide(db, mod, again.id, { decision: 'strike' }));
    expect((await enter(db, 'zed')).ok).toBe(true);
    expect((await decisions(db, 'zed')).find((d) => d.id === second.report)!.appeal).toBe('lost');

    val(await pardon(db, mod, 'zed'));
    expect(val(await enter(db, 'zed')).mutedUntil).toBeNull();
    expect(val(await auditTrail(db, mod))[0]).toMatchObject({
      action: 'pardon',
      member: 'zed',
      actor: 'mod',
    });
  });

  it('acts on reported messages and names; only the receiver may report a message', async () => {
    val(await sendMessage(db, maria, 'nikos', { body: 'Κάτι άσχημο χωρίς κακή λέξη' }));
    const [m] = (await db.select().from(s.message).where(eq(s.message.fromId, 'maria'))).slice(-1);
    const about = { kind: 'message', target: `${m.id}`, reason: 'insult' };
    expect(why(await reportContent(db, eleni, about))).toBe('not found');
    val(await reportContent(db, nikos, about));
    val(await reportContent(db, nikos, { kind: 'profile', target: 'eleni', reason: 'other' }));
    for (const x of val(await queue(db, mod)))
      val(await decide(db, mod, x.id, { decision: 'remove' }));
    expect(val(await conversation(db, nikos, 'maria', 0)).at(-1)!.body).toBeNull();
    expect(val(await enter(db, 'eleni')).nickname).toMatch(/^Μέλος-\d+$/);
    expect((await memberPage(db, maria, val(await enter(db, 'eleni')).nickname)).ok).toBe(true);
  });

  it('keeps no location in pictures and shows none before a moderator has seen it', async () => {
    const exif = Buffer.concat([Buffer.from([0xff, 0xe1, 0, 12]), Buffer.from('Exif GPS 3')]);
    expect(stripJpeg(jpeg([exif]))).toEqual(jpeg());
    expect(jpegSize(jpeg())).toEqual({ width: 2, height: 3 });
    expect(stripJpeg(Buffer.from('<svg/>'))).toBeNull();
    expect(stripJpeg(jpeg().subarray(0, 6))).toBeNull();
    const { id } = (await storeImage(db, jpeg([exif])))!;
    const p = val(await ask(db, maria, { ...question, image: id }));
    expect(p.held).toEqual(['image']);
    expect(why(await thread(db, nikos, p.id))).toBe('not found');
    const item = val(await queue(db, mod)).find((x) => x.image)!;
    val(await decide(db, mod, item.id, { decision: 'keep' }));
    expect(val(await thread(db, nikos, p.id)).image).toContain(id);
    val(await removeOwn(db, maria, p.id)); // the file goes too
    expect(await db.select().from(media).where(eq(media.id, id))).toEqual([]);
    expect(why(await ask(db, maria, { ...question, image: crypto.randomUUID() }))).toBeTypeOf(
      'object',
    );
  });

  it('erases a member everywhere and leaves the answers of others', async () => {
    const { id } = val(await ask(db, maria, question));
    val(await reply(db, nikos, id, { body: 'Μένει.' }));
    await eraseUser(db, 'maria');
    await eraseUser(db, 'maria');
    const t = val(await thread(db, nikos, id));
    expect([t.title, t.body, t.author, t.replies.length]).toEqual(['', '', null, 1]);
    const left = [];
    for (const [name, table] of Object.entries(s)) {
      if (name === 'community') continue;
      const rows = await db.select().from(table as typeof s.profile);
      if (JSON.stringify(rows).includes('"maria"')) left.push(name);
    }
    expect(left).toEqual([]);
    expect(
      await db
        .select()
        .from(s.post)
        .where(and(eq(s.post.authorId, 'maria'))),
    ).toEqual([]);
  });
});
