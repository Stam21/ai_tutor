import { and, asc, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Result } from '../content/exercises';
import type { Db } from '../db';
import {
  activeSanctions,
  byNickname,
  c,
  enter,
  facesOf,
  missing,
  no,
  notify,
  ok,
  withinLimit,
  type Me,
  type Tx,
} from './members';
import { inGroup } from './posts';
import { RULES } from './rules';
import { auditLog, message, post, profile, report, sanction, studyGroup } from './schema';

export const REASONS = [
  'insult',
  'contact',
  'sexual',
  'violence',
  'distress',
  'spam',
  'other',
] as const;
const reportInput = z.object({
  kind: z.enum(['post', 'message', 'profile', 'group']),
  target: z.string().min(1).max(40), // post or message id, nickname, group id
  reason: z.enum(REASONS),
  note: z.string().trim().max(1000).default(''),
});

/** What a report is about. Null when this member could not have seen it. */
async function targetOf(db: Db, me: Me, kind: string, target: string) {
  const id = /^\d{1,9}$/.test(target) ? Number(target) : 0;
  if (kind === 'post') {
    const [p] = await db.select().from(post).where(eq(post.id, id));
    if (!p || p.status === 'removed' || (p.groupId && !(await inGroup(db, me, p.groupId))))
      return null;
    return { id: String(p.id), subjectId: p.authorId, quote: `${p.title}\n\n${p.body}`.trim() };
  }
  if (kind === 'message') {
    const [m] = await db.select().from(message).where(eq(message.id, id));
    return m && m.toId === me.id ? { id: String(m.id), subjectId: m.fromId, quote: m.body } : null;
  }
  if (kind === 'profile') {
    const p = await byNickname(db, target);
    return p && { id: p.userId, subjectId: p.userId, quote: p.nickname };
  }
  const [g] = await db.select().from(studyGroup).where(eq(studyGroup.id, target));
  return g && (await inGroup(db, me, g.id))
    ? { id: g.id, subjectId: g.ownerId, quote: g.name }
    : null;
}

const mayReport = (db: Db, me: Me) =>
  withinLimit(me, 'reports', async (since) => {
    const [r] = await db
      .select({ c })
      .from(report)
      .where(and(eq(report.reporterId, me.id), gt(report.createdAt, since)));
    return r.c;
  });

export async function reportContent(db: Db, me: Me, raw: unknown): Promise<Result<null>> {
  const p = reportInput.safeParse(raw);
  if (!p.success) return no(400, z.flattenError(p.error));
  const { kind, target, reason, note } = p.data;
  const t = await targetOf(db, me, kind, target);
  if (!t) return missing();
  if (t.subjectId === me.id) return no(403, 'own');
  if (!(await mayReport(db, me))) return no(409, 'limit');
  await db.transaction(async (tx) => {
    await tx
      .insert(report)
      .values({
        ...{ kind, targetId: t.id, subjectId: t.subjectId, reporterId: me.id },
        ...{ reason, note, quote: t.quote },
      })
      .onConflictDoNothing(); // one report per member
    if (kind !== 'post') return;
    const [n] = await tx
      .select({ c: sql<number>`count(distinct ${report.reporterId})::int` })
      .from(report)
      .where(and(eq(report.kind, kind), eq(report.targetId, t.id), isNull(report.decidedAt)));
    if (n.c >= RULES.reportsToHide)
      await tx
        .update(post)
        .set({ status: 'held' })
        .where(and(eq(post.id, Number(t.id)), eq(post.status, 'visible')));
  });
  return ok(null);
}

const chatReportInput = z.object({
  target: z.string().min(1).max(60), // run and line
  author: z.string().min(1),
  reporter: z.string().min(1).nullable(), // null: the filter
  reason: z.enum(REASONS),
  note: z.string().trim().max(1000),
  quote: z.string().min(1).max(200),
});
/** A line of an escape-room chat, sent by the game server. Players cannot change what it says. */
export async function reportChat(db: Db, raw: unknown): Promise<Result<null>> {
  const p = chatReportInput.safeParse(raw);
  if (!p.success) return no(400, z.flattenError(p.error));
  const { target, author, reporter, reason, note, quote } = p.data;
  if (reporter) {
    const me = await enter(db, reporter);
    if (!me.ok) return me;
    if (reporter === author) return no(403, 'own');
    if (!(await mayReport(db, me.value))) return no(409, 'limit');
  }
  await db
    .insert(report)
    .values({
      ...{ kind: 'chat', targetId: target, subjectId: author, reporterId: reporter },
      ...{ reason, note, quote },
    })
    .onConflictDoNothing();
  return ok(null);
}

/** Decisions about me, with the text they are about, and whether I may still object. */
export async function decisions(db: Db, userId: string) {
  const rows = await db
    .select()
    .from(report)
    .where(and(eq(report.subjectId, userId), inArray(report.decision, ['remove', 'strike', 'ban'])))
    .orderBy(desc(report.id))
    .limit(200);
  const objections = await db
    .select()
    .from(report)
    .where(and(eq(report.reporterId, userId), eq(report.reason, 'appeal')));
  const seen = new Set<string>();
  // several reports about one thing are one decision, kept under the first report's number
  return rows
    .reverse()
    .filter((r) => {
      const key = `${r.kind} ${r.targetId}`;
      return r.reason !== 'appeal' && !seen.has(key) && seen.add(key);
    })
    .map((r) => {
      const a = objections.find((x) => x.kind === r.kind && x.targetId === r.targetId);
      return {
        id: r.id,
        ...{ kind: r.kind, reason: r.reason, quote: r.quote, decision: r.decision },
        decidedAt: r.decidedAt,
        appeal: a ? (a.decision === null ? 'open' : a.decision === 'keep' ? 'won' : 'lost') : null,
      };
    })
    .reverse();
}

/** Works for banned members too. One objection per decision. */
export async function appeal(db: Db, userId: string, raw: unknown): Promise<Result<null>> {
  const p = z
    .object({ report: z.number().int().positive(), note: z.string().trim().min(1).max(1000) })
    .safeParse(raw);
  if (!p.success) return no(400, z.flattenError(p.error));
  const [r] = await db.select().from(report).where(eq(report.id, p.data.report));
  if (!r || r.subjectId !== userId || !r.decision || r.decision === 'keep') return missing();
  const added = await db
    .insert(report)
    .values({
      ...{ kind: r.kind, targetId: r.targetId, subjectId: userId, reporterId: userId },
      ...{ reason: 'appeal', note: p.data.note, quote: r.quote },
    })
    .onConflictDoNothing()
    .returning();
  return added.length ? ok(null) : no(409, 'appealed');
}

// ---- moderators ----

/** Open cases, one per post, message or member; signs of distress first, then the oldest. */
export async function queue(db: Db, me: Me) {
  if (!me.mod) return no(403, 'moderators');
  const rows = await db
    .select()
    .from(report)
    .where(isNull(report.decidedAt))
    .orderBy(asc(report.id))
    .limit(300);
  const cases = new Map<string, typeof rows>();
  for (const r of rows) {
    const k = `${r.kind} ${r.targetId}`;
    cases.set(k, [...(cases.get(k) ?? []), r]);
  }
  const faces = await facesOf(
    db,
    rows.map((r) => r.subjectId),
  );
  const strikes = await db
    .select({ id: sanction.userId, c })
    .from(sanction)
    .where(countingStrikes(new Date()))
    .groupBy(sanction.userId);
  const postIds = rows.filter((r) => r.kind === 'post').map((r) => Number(r.targetId));
  const posts = postIds.length ? await db.select().from(post).where(inArray(post.id, postIds)) : [];
  const out = [...cases.values()].map((rs) => {
    const [r] = rs;
    const p = r.kind === 'post' ? posts.find((x) => x.id === Number(r.targetId)) : undefined;
    return {
      id: r.id,
      kind: r.kind,
      quote: r.quote,
      image: p?.image ?? null,
      hidden: p ? p.status !== 'visible' : false,
      thread: p && !p.groupId ? (p.threadId ?? p.id) : null,
      author: (r.subjectId && faces.get(r.subjectId)) || null,
      strikes: strikes.find((s) => s.id === r.subjectId)?.c ?? 0,
      reports: rs.map((x) => ({ reason: x.reason, note: x.note, byFilter: !x.reporterId })),
      createdAt: r.createdAt,
    };
  });
  const urgent = (x: (typeof out)[number]) =>
    Number(x.reports.some((r) => r.reason === 'distress'));
  return ok(out.sort((a, b) => urgent(b) - urgent(a)));
}

const countingStrikes = (now: Date) =>
  and(
    eq(sanction.kind, 'strike'),
    eq(sanction.lifted, false),
    gt(sanction.createdAt, new Date(+now - RULES.strikeDays * 864e5)),
  )!;

const audit = (tx: Tx, me: Me, subjectId: string | null, action: string, target: string) =>
  tx.insert(auditLog).values({ actorId: me.id, subjectId, action, target });

/** First strike: a warning. Second: no writing for a week. Third: out. */
async function punish(
  tx: Tx,
  userId: string,
  reportId: number,
  how: 'strike' | 'ban',
  now: Date,
): Promise<'strike' | 'mute' | 'ban'> {
  const add = (kind: string, until: Date | null = null) =>
    tx.insert(sanction).values({ userId, kind, reportId, until, createdAt: now });
  if (how === 'ban') return (await add('ban'), 'ban');
  await add('strike');
  const [n] = await tx
    .select({ c })
    .from(sanction)
    .where(and(eq(sanction.userId, userId), countingStrikes(now)));
  if (n.c === 1) return 'strike';
  if (n.c === 2) return (await add('mute', new Date(+now + RULES.muteDays * 864e5)), 'mute');
  return (await add('ban'), 'ban');
}

const decisionInput = z.object({ decision: z.enum(['keep', 'remove', 'strike', 'ban']) });

/** One decision closes every open report about the same thing and tells both sides. */
export async function decide(
  db: Db,
  me: Me,
  id: number,
  raw: unknown,
  now = new Date(),
): Promise<Result<null>> {
  if (!me.mod) return no(403, 'moderators');
  const p = decisionInput.safeParse(raw);
  if (!p.success) return no(400, z.flattenError(p.error));
  const { decision } = p.data;
  return db.transaction(async (tx) => {
    const [r] = await tx.select().from(report).where(eq(report.id, id)).for('update');
    if (!r) return missing();
    if (r.decidedAt) return no(409, 'decided');
    if (r.subjectId === me.id) return no(403, 'own');
    const same = and(eq(report.kind, r.kind), eq(report.targetId, r.targetId))!;
    const closed = await tx
      .update(report)
      .set({ decision, decidedBy: me.id, decidedAt: now })
      .where(and(same, isNull(report.decidedAt)))
      .returning();
    const objection = closed.some((x) => x.reason === 'appeal');
    const title = r.quote.slice(0, 80);
    const tell = async (kind: Parameters<typeof notify>[2]) =>
      r.subjectId && notify(tx, [r.subjectId], kind, null, { report: r.id, title });

    if (decision === 'keep') {
      let back = false;
      if (r.kind === 'post')
        back =
          (
            await tx
              .update(post)
              .set({ status: 'visible' })
              .where(
                and(eq(post.id, Number(r.targetId)), inArray(post.status, ['held', 'removed'])),
              )
              .returning({ id: post.id })
          ).length > 0;
      if (r.kind === 'message' && objection)
        await tx
          .update(message)
          .set({ removed: false })
          .where(eq(message.id, Number(r.targetId)));
      if (objection) {
        const about = tx.select({ id: report.id }).from(report).where(same);
        await tx.update(sanction).set({ lifted: true }).where(inArray(sanction.reportId, about));
        await tell('restored');
      } else if (back) await tell('approved');
    } else {
      if (r.kind === 'post')
        await tx
          .update(post)
          .set({ status: 'removed' })
          .where(eq(post.id, Number(r.targetId)));
      if (r.kind === 'message')
        await tx
          .update(message)
          .set({ removed: true })
          .where(eq(message.id, Number(r.targetId)));
      if (r.kind === 'profile') {
        const nickname = `Μέλος-${r.id}`;
        await tx
          .update(profile)
          .set({
            nickname,
            nicknameKey: nickname.toLowerCase().replace('έ', 'ε').replace('ς', 'σ'),
          })
          .where(eq(profile.userId, r.targetId));
      }
      if (r.kind === 'group')
        await tx
          .update(studyGroup)
          .set({ name: `Ομάδα ${r.id}` })
          .where(eq(studyGroup.id, r.targetId));
      // An objection that fails changes nothing more: it must not cost a second strike.
      if (decision === 'remove' || !r.subjectId || objection) await tell('removed');
      else await tell(await punish(tx, r.subjectId, r.id, decision, now));
    }
    const reporters = closed.flatMap((x) =>
      x.reporterId && x.reason !== 'appeal' ? [x.reporterId] : [],
    );
    await notify(tx, reporters, 'report_closed', null, {
      title,
      kept: decision === 'keep' ? 1 : 0,
    });
    await audit(
      tx,
      me,
      r.subjectId,
      decision,
      `${r.kind}:${r.kind === 'profile' ? '' : r.targetId}#${r.id}`,
    );
    return ok(null);
  });
}

export async function auditTrail(db: Db, me: Me) {
  if (!me.mod) return no(403, 'moderators');
  const rows = await db.select().from(auditLog).orderBy(desc(auditLog.id)).limit(100);
  const faces = await facesOf(
    db,
    rows.flatMap((r) => [r.actorId, r.subjectId]),
  );
  return ok(
    rows.map((r) => ({
      id: r.id,
      ...{ action: r.action, target: r.target, createdAt: r.createdAt },
      actor: faces.get(r.actorId)?.nickname ?? null,
      member: (r.subjectId && faces.get(r.subjectId)?.nickname) || null,
    })),
  );
}

/** Lifts what is in force for a member: the way back for a ban that was a mistake. */
export async function pardon(db: Db, me: Me, nickname: string): Promise<Result<null>> {
  if (!me.mod) return no(403, 'moderators');
  const p = await byNickname(db, nickname);
  if (!p) return missing();
  if (p.userId === me.id) return no(403, 'own');
  await db.transaction(async (tx) => {
    const active = await activeSanctions(tx, p.userId);
    if (!active.length) return;
    await tx
      .update(sanction)
      .set({ lifted: true })
      .where(
        inArray(
          sanction.id,
          active.map((s) => s.id),
        ),
      );
    await notify(tx, [p.userId], 'restored');
    await audit(tx, me, p.userId, 'pardon', '');
  });
  return ok(null);
}
