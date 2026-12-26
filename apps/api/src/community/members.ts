import { and, desc, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { checkText, type TextReason } from '@ai-tutor/content-schema/text-filter';
import type { Result } from '../content/exercises';
import { subjectSlugs } from '../curriculum/curriculum';
import type { Db } from '../db';
import { myGames } from '../games/games';
import { peopleOf } from '../identity/directory';
import { ageOn } from '../identity/profile';
import { progressSummary } from '../progress/xp-worker';
import { normalizeGreek } from '../text/greek';
import { communityMode, RULES, type Limited } from './rules';
import { block, friendship, message, notification, profile, report, sanction } from './schema';

export type Tx = Pick<Db, 'select' | 'insert' | 'update' | 'delete' | 'execute'>;
export const no = (
  status: 400 | 403 | 404 | 409,
  error: unknown,
): Extract<Result<never>, { ok: false }> => ({ ok: false, status, error });
export const ok = <T>(value: T): Extract<Result<T>, { ok: true }> => ({ ok: true, value });
export const missing = () => no(404, 'not found');

export type Me = {
  id: string;
  nickname: string;
  student: boolean;
  mod: boolean;
  fresh: boolean; // in the first days
  mutedUntil: Date | null;
};
export const isMod = (role: string) => role === 'admin' || role === 'moderator';

export async function activeSanctions(db: Tx, userId: string, now = new Date()) {
  return db
    .select()
    .from(sanction)
    .where(
      and(
        eq(sanction.userId, userId),
        eq(sanction.lifted, false),
        inArray(sanction.kind, ['mute', 'ban']),
        or(isNull(sanction.until), gt(sanction.until, now)),
      ),
    )
    .orderBy(desc(sanction.id));
}

/** Why this account may not take part, or null. Age is what the account says: see docs/community.md. */
async function closedFor(db: Db, userId: string, now: Date) {
  if (communityMode() === 'off') return 'off';
  const p = (await peopleOf(db, [userId])).get(userId);
  if (!p || p.role === 'parent') return 'role';
  if (p.role !== 'student') return null; // staff
  if (!p.birthDate || ageOn(p.birthDate, now) < RULES.minAge) return 'age';
  return p.consentStatus === 'not_required' || p.consentStatus === 'granted' ? null : 'consent';
}

/** The gate of every community route: a member of the right age, not banned. */
export async function enter(db: Db, userId: string, now = new Date()): Promise<Result<Me>> {
  const closed = await closedFor(db, userId, now);
  if (closed) return no(403, closed);
  const [p] = await db.select().from(profile).where(eq(profile.userId, userId));
  if (!p) return no(403, 'join');
  const active = await activeSanctions(db, userId, now);
  if (active.some((s) => s.kind === 'ban')) return no(403, 'banned');
  const { role } = (await peopleOf(db, [userId])).get(userId)!;
  return ok({
    id: userId,
    nickname: p.nickname,
    student: role === 'student',
    mod: isMod(role),
    fresh: role === 'student' && +now - +p.createdAt < RULES.freshDays * 864e5,
    mutedUntil: active[0]?.until ?? null,
  });
}

/** Answer of GET /community/me: what the web app should show, also for those who may not enter. */
export async function me(db: Db, userId: string, now = new Date()) {
  const r = await enter(db, userId, now);
  if (!r.ok) {
    if (r.error !== 'banned')
      return { state: String(r.error), beta: r.error === 'join' && communityMode() === 'beta' };
    const [ban] = (await activeSanctions(db, userId, now)).filter((s) => s.kind === 'ban');
    return { state: 'banned', until: ban.until, reportId: ban.reportId };
  }
  const { nickname, avatar, subjects, showClass, showSubjects, showBadges, showRating } = profile;
  const [p] = await db
    .select({ nickname, avatar, subjects, showClass, showSubjects, showBadges, showRating })
    .from(profile)
    .where(eq(profile.userId, userId));
  const [n] = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(notification)
    .where(and(eq(notification.userId, userId), isNull(notification.readAt)));
  const [open] = r.value.mod
    ? await db
        .select({ c: sql<number>`count(distinct (${report.kind}, ${report.targetId}))::int` })
        .from(report)
        .where(isNull(report.decidedAt))
    : [];
  const { student, mod, fresh, mutedUntil } = r.value;
  return {
    state: 'ok',
    ...{ student, mod, fresh, mutedUntil, unread: n.c, reports: open?.c ?? 0 },
    profile: p,
  };
}

// ---- text and limits ----

/** `held` text is stored but only its writer and the moderators see it. */
export function screen(...texts: string[]): Result<{ held: TextReason[] }> {
  const { verdict, reasons } = checkText(...texts);
  return verdict === 'block' ? no(400, { text: reasons }) : ok({ held: reasons });
}

// shortcut: counted from the tables and not locked, so parallel requests can pass a limit by a few; use Redis counters under abuse.
export async function withinLimit(me: Me, what: Limited, count: (since: Date) => Promise<number>) {
  const [max, minutes, fresh] = RULES[what];
  return (await count(new Date(Date.now() - minutes * 60_000))) < (me.fresh ? fresh : max);
}
export const c = sql<number>`count(*)::int`;

// ---- profiles ----

const AVATARS = /^(pi|sigma|omega|delta|phi)-(sun|coral|mint|sky|cobalt)$/;
export const profileInput = z.object({
  nickname: z
    .string()
    .trim()
    .min(3)
    .max(20)
    .regex(/^[\p{Script=Greek}a-zA-Z0-9][\p{Script=Greek}a-zA-Z0-9_.-]*$/u),
  avatar: z.string().regex(AVATARS),
  subjects: z.array(z.string().max(40)).max(12),
  showClass: z.boolean(),
  showSubjects: z.boolean(),
  showBadges: z.boolean(),
  showRating: z.boolean(),
  acceptRules: z.literal(true).optional(), // needed to join
  betaCode: z.string().max(100).optional(),
});

export async function saveProfile(db: Db, userId: string, raw: unknown): Promise<Result<null>> {
  const closed = await closedFor(db, userId, new Date());
  if (closed) return no(403, closed);
  if ((await activeSanctions(db, userId)).some((s) => s.kind === 'ban')) return no(403, 'banned');
  const p = profileInput.safeParse(raw);
  if (!p.success) return no(400, z.flattenError(p.error));
  const { acceptRules, betaCode, ...d } = p.data;
  const [old] = await db.select().from(profile).where(eq(profile.userId, userId));
  if (!old && !acceptRules) return no(400, { fieldErrors: { acceptRules: ['required'] } });
  if (!old && communityMode() === 'beta' && betaCode?.trim() !== process.env.COMMUNITY_BETA_CODE)
    return no(400, { fieldErrors: { betaCode: ['wrong'] } });
  const key = normalizeGreek(d.nickname);
  // A name nobody reviews has to be clean, and must not give away the surname.
  const surnames = ((await peopleOf(db, [userId])).get(userId)?.name ?? '').split(/\s+/).slice(1);
  if (surnames.some((s) => s.length > 3 && key.includes(normalizeGreek(s))))
    return no(400, { fieldErrors: { nickname: ['realName'] } });
  if (checkText(d.nickname, d.nickname.replace(/[_.\-\d]+/g, ' ')).verdict !== 'ok')
    return no(400, { fieldErrors: { nickname: ['text'] } });
  const known = await subjectSlugs(db);
  if (!d.subjects.every((s) => known.includes(s)))
    return no(400, { fieldErrors: { subjects: ['unknown'] } });
  const [taken] = await db
    .select({ id: profile.userId })
    .from(profile)
    .where(eq(profile.nicknameKey, key));
  if (taken && taken.id !== userId) return no(400, { fieldErrors: { nickname: ['taken'] } });
  const row = { ...d, nicknameKey: key };
  const saved = await db
    .insert(profile)
    .values({ userId, ...row })
    .onConflictDoUpdate({ target: profile.userId, set: row })
    .returning()
    .catch(() => []); // the nickname went to someone else a moment ago
  return saved.length ? ok(null) : no(400, { fieldErrors: { nickname: ['taken'] } });
}

export type Face = { nickname: string; avatar: string; staff: boolean };
/** How members appear to each other: never the account's name or id. */
export async function facesOf(db: Db, ids: (string | null)[]): Promise<Map<string, Face>> {
  const known = [...new Set(ids.filter((x): x is string => !!x))];
  if (!known.length) return new Map();
  const rows = await db.select().from(profile).where(inArray(profile.userId, known));
  const people = await peopleOf(db, known);
  return new Map(
    rows.map((r) => [
      r.userId,
      {
        nickname: r.nickname,
        avatar: r.avatar,
        staff: people.get(r.userId)?.role !== 'student',
      },
    ]),
  );
}

export async function byNickname(db: Db, nickname: string) {
  const [p] = await db
    .select()
    .from(profile)
    .where(eq(profile.nicknameKey, normalizeGreek(nickname)));
  return p ?? null;
}

// ---- friends and blocks ----

const pair = (a: string, b: string) =>
  or(
    and(eq(friendship.fromId, a), eq(friendship.toId, b)),
    and(eq(friendship.fromId, b), eq(friendship.toId, a)),
  );
export type Relation = 'me' | 'none' | 'sent' | 'received' | 'friends';
export async function relationOf(db: Tx, me: string, other: string): Promise<Relation> {
  if (me === other) return 'me';
  const rows = await db.select().from(friendship).where(pair(me, other));
  if (rows.some((r) => r.accepted)) return 'friends';
  return rows.length ? (rows[0].fromId === me ? 'sent' : 'received') : 'none';
}
export async function blockedEitherWay(db: Tx, a: string, b: string) {
  const rows = await db
    .select()
    .from(block)
    .where(
      or(
        and(eq(block.userId, a), eq(block.blockedId, b)),
        and(eq(block.userId, b), eq(block.blockedId, a)),
      ),
    );
  return { any: rows.length > 0, byMe: rows.some((r) => r.userId === a) };
}
export async function isStudent(db: Db, userId: string) {
  return (await peopleOf(db, [userId])).get(userId)?.role === 'student';
}

export async function memberPage(db: Db, me: Me, nickname: string) {
  const p = await byNickname(db, nickname);
  if (!p) return missing();
  const blocked = await blockedEitherWay(db, me.id, p.userId);
  if (blocked.any && !blocked.byMe && !me.mod) return missing();
  const person = (await peopleOf(db, [p.userId])).get(p.userId);
  if (!person) return missing();
  const student = person.role === 'student';
  const relation = await relationOf(db, me.id, p.userId);
  return ok({
    nickname: p.nickname,
    avatar: p.avatar,
    staff: !student,
    schoolClass: p.showClass ? person.schoolClass : null,
    subjects: p.showSubjects ? p.subjects : [],
    badges: p.showBadges && student ? (await progressSummary(db, p.userId)).badges : [],
    ratings:
      p.showRating && student
        ? (await myGames(db, p.userId)).ratings.map(({ subject, rating }) => ({ subject, rating }))
        : [],
    relation,
    blocked: blocked.byMe,
    canBefriend: me.student && student,
  });
}

export async function friends(db: Db, me: Me) {
  const rows = await db
    .select()
    .from(friendship)
    .where(or(eq(friendship.fromId, me.id), eq(friendship.toId, me.id)))
    .orderBy(desc(friendship.createdAt));
  const other = (r: (typeof rows)[number]) => (r.fromId === me.id ? r.toId : r.fromId);
  const faces = await facesOf(db, rows.map(other));
  const pick = (f: (r: (typeof rows)[number]) => boolean) =>
    rows.filter(f).flatMap((r) => faces.get(other(r)) ?? []);
  return {
    friends: pick((r) => r.accepted),
    received: pick((r) => !r.accepted && r.toId === me.id),
    sent: pick((r) => !r.accepted && r.fromId === me.id),
  };
}

/** Sends a request, or accepts the one the other side has sent. Only between two student accounts. */
export async function befriend(db: Db, me: Me, nickname: string): Promise<Result<Relation>> {
  const p = await byNickname(db, nickname);
  if (!p || p.userId === me.id || (await blockedEitherWay(db, me.id, p.userId)).any)
    return missing();
  if (!me.student || !(await isStudent(db, p.userId))) return no(403, 'students');
  const relation = await relationOf(db, me.id, p.userId);
  if (relation === 'friends' || relation === 'sent') return ok(relation);
  if (relation === 'received') {
    await db.update(friendship).set({ accepted: true }).where(pair(me.id, p.userId));
    await notify(db, [p.userId], 'friend_accepted', me.id);
    return ok('friends');
  }
  if (me.mutedUntil) return no(403, 'muted');
  const allowed = await withinLimit(me, 'requests', async (since) => {
    const [r] = await db
      .select({ c })
      .from(friendship)
      .where(and(eq(friendship.fromId, me.id), gt(friendship.createdAt, since)));
    return r.c;
  });
  if (!allowed) return no(409, 'limit');
  await db.insert(friendship).values({ fromId: me.id, toId: p.userId }).onConflictDoNothing();
  await notify(db, [p.userId], 'friend_request', me.id);
  return ok('sent');
}

export async function unfriend(db: Db, me: Me, nickname: string): Promise<Result<null>> {
  const p = await byNickname(db, nickname);
  if (!p) return missing();
  await db.delete(friendship).where(pair(me.id, p.userId));
  return ok(null);
}

export async function setBlock(
  db: Db,
  me: Me,
  nickname: string,
  on: boolean,
): Promise<Result<null>> {
  const p = await byNickname(db, nickname);
  if (!p || p.userId === me.id) return missing();
  const row = { userId: me.id, blockedId: p.userId };
  if (on) {
    await db.insert(block).values(row).onConflictDoNothing();
    await db.delete(friendship).where(pair(me.id, p.userId));
  } else await db.delete(block).where(and(eq(block.userId, me.id), eq(block.blockedId, p.userId)));
  return ok(null);
}

// ---- notifications ----

export type NoticeKind =
  | 'friend_request'
  | 'friend_accepted'
  | 'reply'
  | 'accepted_answer'
  | 'message'
  | 'invite'
  | 'approved'
  | 'removed'
  | 'strike'
  | 'mute'
  | 'ban'
  | 'restored'
  | 'report_closed';

export async function notify(
  db: Tx,
  to: string[],
  kind: NoticeKind,
  fromId: string | null = null,
  data: Record<string, string | number> = {},
) {
  if (to.length)
    await db.insert(notification).values(to.map((userId) => ({ userId, kind, fromId, data })));
}

export async function notices(db: Db, me: Me) {
  const rows = await db
    .select()
    .from(notification)
    .where(eq(notification.userId, me.id))
    .orderBy(desc(notification.id))
    .limit(50);
  const faces = await facesOf(
    db,
    rows.map((r) => r.fromId),
  );
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    from: (r.fromId && faces.get(r.fromId)?.nickname) || null,
    data: r.data,
    read: !!r.readAt,
    createdAt: r.createdAt,
  }));
}
export const readNotices = (db: Db, me: Me) =>
  db
    .update(notification)
    .set({ readAt: new Date() })
    .where(and(eq(notification.userId, me.id), isNull(notification.readAt)));

// ---- messages: between two friends who both have student accounts, nobody else ----

const between = (a: string, b: string) =>
  or(
    and(eq(message.fromId, a), eq(message.toId, b)),
    and(eq(message.fromId, b), eq(message.toId, a)),
  );

async function correspondent(db: Db, me: Me, nickname: string) {
  const p = await byNickname(db, nickname);
  if (!p) return missing();
  if (!me.student || !(await isStudent(db, p.userId))) return no(403, 'students');
  if ((await relationOf(db, me.id, p.userId)) !== 'friends') return no(403, 'friends');
  return ok(p);
}

export async function conversation(db: Db, me: Me, nickname: string, after: number) {
  const p = await correspondent(db, me, nickname);
  if (!p.ok) return p;
  const rows = await db
    .select()
    .from(message)
    .where(and(between(me.id, p.value.userId), gt(message.id, after)))
    .orderBy(desc(message.id))
    .limit(100); // shortcut: the last 100 only, add paging when friends ask for older messages
  await db
    .update(message)
    .set({ readAt: new Date() })
    .where(
      and(eq(message.fromId, p.value.userId), eq(message.toId, me.id), isNull(message.readAt)),
    );
  await db
    .update(notification)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notification.userId, me.id),
        eq(notification.fromId, p.value.userId),
        eq(notification.kind, 'message'),
        isNull(notification.readAt),
      ),
    );
  return ok(
    rows.reverse().map((m) => ({
      id: m.id,
      mine: m.fromId === me.id,
      body: m.removed ? null : m.body,
      createdAt: m.createdAt,
    })),
  );
}

export const messageInput = z.object({ body: z.string().trim().min(1).max(1000) });
export async function sendMessage(
  db: Db,
  me: Me,
  nickname: string,
  raw: unknown,
): Promise<Result<{ id: number; distress: boolean }>> {
  const d = messageInput.safeParse(raw);
  if (!d.success) return no(400, z.flattenError(d.error));
  const p = await correspondent(db, me, nickname);
  if (!p.ok) return p;
  if (me.mutedUntil) return no(403, 'muted');
  const to = p.value.userId;
  if (me.fresh) {
    const [got] = await db
      .select({ id: message.id })
      .from(message)
      .where(and(eq(message.fromId, to), eq(message.toId, me.id)))
      .limit(1);
    if (!got) return no(403, 'fresh');
  }
  const { reasons } = checkText(d.data.body);
  // Nobody can approve a private message in time, so anything doubtful is refused. A cry for help is delivered, and moderators see it.
  const refused = reasons.filter((r) => r !== 'distress');
  if (refused.length) return no(400, { text: refused });
  const allowed = await withinLimit(me, 'messages', async (since) => {
    const [r] = await db
      .select({ c })
      .from(message)
      .where(and(eq(message.fromId, me.id), gt(message.createdAt, since)));
    return r.c;
  });
  if (!allowed) return no(409, 'limit');
  const distress = reasons.includes('distress');
  const id = await db.transaction(async (tx) => {
    const [m] = await tx
      .insert(message)
      .values({ fromId: me.id, toId: to, body: d.data.body })
      .returning({ id: message.id });
    if (distress)
      await tx.insert(report).values({
        ...{ kind: 'message', targetId: String(m.id), subjectId: me.id },
        ...{ reason: 'distress', quote: d.data.body },
      });
    const [waiting] = await tx
      .select({ id: notification.id })
      .from(notification)
      .where(
        and(
          eq(notification.userId, to),
          eq(notification.fromId, me.id),
          eq(notification.kind, 'message'),
          isNull(notification.readAt),
        ),
      );
    if (!waiting) await notify(tx, [to], 'message', me.id);
    return m.id;
  });
  return ok({ id, distress });
}

/** Friends to write to, those with unread messages first. */
export async function inbox(db: Db, me: Me) {
  const { friends: list } = await friends(db, me);
  const unread = await db
    .select({ nickname: profile.nickname, c })
    .from(message)
    .innerJoin(profile, eq(profile.userId, message.fromId))
    .where(and(eq(message.toId, me.id), isNull(message.readAt)))
    .groupBy(profile.nickname);
  const by = new Map(unread.map((u) => [u.nickname, u.c]));
  return list
    .map((f) => ({ ...f, unread: by.get(f.nickname) ?? 0 }))
    .sort((a, b) => b.unread - a.unread);
}
