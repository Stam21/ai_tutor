import { randomInt, randomUUID } from 'node:crypto';
import {
  and,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lt,
  ne,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import type { TextReason } from '@ai-tutor/content-schema/text-filter';
import { getPublished } from '../content/public';
import { deleteMedia } from '../content/media';
import type { Result } from '../content/exercises';
import { chapterInfo, subjectSlugs } from '../curriculum/curriculum';
import type { Db } from '../db';
import { peopleOf } from '../identity/directory';
import { normalizeGreek } from '../text/greek';
import {
  blockedEitherWay,
  byNickname,
  c,
  facesOf,
  isStudent,
  missing,
  no,
  notify,
  ok,
  relationOf,
  screen,
  withinLimit,
  type Me,
  type Tx,
} from './members';
import { mediaUrl } from './images';
import { RULES } from './rules';
import { block, groupMember, post, report, studyGroup, vote } from './schema';

type Post = typeof post.$inferSelect;
const PAGE = 20;

export const inGroup = async (db: Tx, me: Pick<Me, 'id'>, groupId: string) =>
  (
    await db
      .select({ id: groupMember.userId })
      .from(groupMember)
      .where(and(eq(groupMember.groupId, groupId), eq(groupMember.userId, me.id)))
  ).length > 0;

const mayRead = async (db: Tx, me: Me, p: Post) =>
  (p.status === 'visible' || p.authorId === me.id || me.mod) &&
  (!p.groupId || (await inGroup(db, me, p.groupId)));

/** Visible posts plus the writer's own ones that wait for a moderator, without people the reader has blocked. */
const readable = (db: Db, me: Me) =>
  and(
    or(eq(post.status, 'visible'), and(eq(post.status, 'held'), eq(post.authorId, me.id))),
    or(
      isNull(post.authorId),
      notInArray(
        post.authorId,
        db.select({ id: block.blockedId }).from(block).where(eq(block.userId, me.id)),
      ),
    ),
  )!;

async function views(db: Db, me: Me, rows: Post[]) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const faces = await facesOf(
    db,
    rows.map((r) => r.authorId),
  );
  const votes = await db
    .select({ id: vote.postId, c, mine: sql<boolean>`bool_or(${vote.userId} = ${me.id})` })
    .from(vote)
    .where(inArray(vote.postId, ids))
    .groupBy(vote.postId);
  const answer = alias(post, 'answer');
  const answers = await db
    .select({ id: answer.threadId, c })
    .from(answer)
    .where(and(inArray(answer.threadId, ids), eq(answer.status, 'visible')))
    .groupBy(answer.threadId);
  return rows.map((r) => {
    const v = votes.find((x) => x.id === r.id);
    return {
      id: r.id,
      subject: r.subject,
      chapterId: r.chapterId,
      exerciseId: r.exerciseId,
      title: r.title,
      body: r.body,
      image: r.image,
      held: r.status === 'held',
      author: (r.authorId && faces.get(r.authorId)) || null,
      mine: r.authorId === me.id,
      votes: v?.c ?? 0,
      voted: !!v?.mine,
      answers: answers.find((x) => x.id === r.id)?.c ?? 0,
      acceptedId: r.acceptedId,
      createdAt: r.createdAt,
    };
  });
}

export const threadQuery = z.object({
  subject: z.string().max(40).optional(),
  chapter: z.coerce.number().int().positive().optional(),
  exercise: z.coerce.number().int().positive().optional(),
  group: z.string().max(40).optional(),
  q: z.string().trim().max(100).optional(),
  open: z.literal('1').optional(), // without an accepted answer
  before: z.coerce.number().int().positive().optional(),
});
// shortcut: search is an unindexed substring match, add a trigram index or Meilisearch when threads reach the tens of thousands.
export async function threads(db: Db, me: Me, q: z.infer<typeof threadQuery>) {
  if (q.group && !(await inGroup(db, me, q.group))) return missing();
  const words = normalizeGreek(q.q ?? '')
    .split(/\s+/)
    .filter(Boolean);
  const where: (SQL | undefined)[] = [
    isNull(post.threadId),
    readable(db, me),
    q.group ? eq(post.groupId, q.group) : isNull(post.groupId),
    q.subject ? eq(post.subject, q.subject) : undefined,
    q.chapter ? eq(post.chapterId, q.chapter) : undefined,
    q.exercise ? eq(post.exerciseId, q.exercise) : undefined,
    q.open ? isNull(post.acceptedId) : undefined,
    q.before ? lt(post.id, q.before) : undefined,
    ...words.map((w) => sql`position(${w} in ${post.search}) > 0`),
  ];
  const rows = await db
    .select()
    .from(post)
    .where(and(...where))
    .orderBy(desc(post.id))
    .limit(PAGE + 1);
  return ok({ items: await views(db, me, rows.slice(0, PAGE)), more: rows.length > PAGE });
}

export async function thread(db: Db, me: Me, id: number) {
  const [head] = await db
    .select()
    .from(post)
    .where(and(eq(post.id, id), isNull(post.threadId)));
  if (!head || !(await mayRead(db, me, head))) return missing();
  const replies = await db
    .select()
    .from(post)
    .where(and(eq(post.threadId, id), readable(db, me)))
    .orderBy(post.id)
    .limit(200); // shortcut: 200 answers per question, add paging if a thread ever gets there
  const [t, ...rest] = await views(db, me, [head, ...replies]);
  rest.sort(
    (a, b) =>
      Number(b.id === t.acceptedId) - Number(a.id === t.acceptedId) ||
      b.votes - a.votes ||
      a.id - b.id,
  );
  const [group] = head.groupId
    ? await db
        .select({ id: studyGroup.id, name: studyGroup.name })
        .from(studyGroup)
        .where(eq(studyGroup.id, head.groupId))
    : [];
  return ok({
    ...t,
    group: group ?? null,
    chapter: head.chapterId ? ((await chapterInfo(db, head.chapterId))?.title ?? null) : null,
    exercise: head.exerciseId ? ((await getPublished(db, head.exerciseId))?.title ?? null) : null,
    replies: rest,
  });
}

const body = z.string().trim().min(1).max(5000);
const image = z.uuid().optional();
const threadInput = z.object({
  title: z.string().trim().min(5).max(150),
  body,
  image,
  subject: z.string().max(40).optional(),
  chapter: z.number().int().positive().optional(),
  exercise: z.number().int().positive().optional(),
  group: z.string().max(40).optional(),
});
const replyInput = z.object({ body, image });

/** The checks every post goes through. Pictures and doubtful text wait for a moderator. */
async function admit(db: Db, me: Me, texts: string[], picture?: string) {
  if (me.mutedUntil) return no(403, 'muted');
  if (picture && me.fresh) return no(403, 'fresh');
  const s = screen(...texts);
  if (!s.ok) return s;
  const url = picture ? await mediaUrl(db, picture) : null;
  if (picture && !url) return no(400, { fieldErrors: { image: ['unknown'] } });
  const allowed = await withinLimit(me, 'posts', async (since) => {
    const [r] = await db
      .select({ c })
      .from(post)
      .where(and(eq(post.authorId, me.id), gt(post.createdAt, since)));
    return r.c;
  });
  if (!allowed) return no(409, 'limit');
  return ok({ url, held: [...s.value.held, ...(url ? (['image'] as const) : [])] });
}

async function store(
  tx: Tx,
  row: typeof post.$inferInsert,
  held: (TextReason | 'image')[],
): Promise<{ id: number; held: string[] }> {
  const [p] = await tx
    .insert(post)
    .values({
      ...row,
      status: held.length ? 'held' : 'visible',
      search: normalizeGreek(`${row.title ?? ''} ${row.body}`),
    })
    .returning({ id: post.id });
  if (held.length)
    await tx.insert(report).values({
      ...{ kind: 'post', targetId: String(p.id), subjectId: row.authorId },
      // distress first: it is what a moderator must see at once
      reason: held.includes('distress') ? 'distress' : held[0],
      quote: [row.title, row.body].filter(Boolean).join('\n\n'),
    });
  return { id: p.id, held };
}

export async function ask(
  db: Db,
  me: Me,
  raw: unknown,
): Promise<Result<{ id: number; held: string[] }>> {
  const p = threadInput.safeParse(raw);
  if (!p.success) return no(400, z.flattenError(p.error));
  const d = p.data;
  let subject = d.subject;
  if (d.group && !(await inGroup(db, me, d.group))) return missing();
  if (d.exercise) {
    const e = await getPublished(db, d.exercise);
    if (!e) return no(400, { fieldErrors: { exercise: ['unknown'] } });
    subject = e.subject;
  }
  if (d.chapter) {
    const ch = await chapterInfo(db, d.chapter);
    if (!ch || (subject && ch.subject !== subject))
      return no(400, { fieldErrors: { chapter: ['unknown'] } });
    subject = ch.subject;
  }
  if (subject ? !(await subjectSlugs(db)).includes(subject) : !d.group)
    return no(400, { fieldErrors: { subject: ['unknown'] } });
  const a = await admit(db, me, [d.title, d.body], d.image);
  if (!a.ok) return a;
  return ok(
    await db.transaction((tx) =>
      store(
        tx,
        {
          ...{ authorId: me.id, title: d.title, body: d.body, image: a.value.url, subject },
          ...{ chapterId: d.chapter, exerciseId: d.exercise, groupId: d.group },
        },
        a.value.held,
      ),
    ),
  );
}

export async function reply(
  db: Db,
  me: Me,
  threadId: number,
  raw: unknown,
): Promise<Result<{ id: number; held: string[] }>> {
  const p = replyInput.safeParse(raw);
  if (!p.success) return no(400, z.flattenError(p.error));
  const [head] = await db
    .select()
    .from(post)
    .where(and(eq(post.id, threadId), isNull(post.threadId)));
  if (!head || !(await mayRead(db, me, head))) return missing();
  if (head.authorId && (await blockedEitherWay(db, me.id, head.authorId)).any)
    return no(403, 'blocked');
  const a = await admit(db, me, [p.data.body], p.data.image);
  if (!a.ok) return a;
  return ok(
    await db.transaction(async (tx) => {
      const r = await store(
        tx,
        {
          ...{ authorId: me.id, threadId, groupId: head.groupId, body: p.data.body },
          image: a.value.url,
        },
        a.value.held,
      );
      if (!r.held.length && head.authorId && head.authorId !== me.id)
        await notify(tx, [head.authorId], 'reply', me.id, { thread: threadId, title: head.title });
      return r;
    }),
  );
}

async function readablePost(db: Db, me: Me, id: number) {
  const [p] = await db.select().from(post).where(eq(post.id, id));
  return p && p.status === 'visible' && (await mayRead(db, me, p)) ? p : null;
}

export async function setVote(db: Db, me: Me, id: number, on: boolean): Promise<Result<null>> {
  const p = await readablePost(db, me, id);
  if (!p) return missing();
  if (p.authorId === me.id) return no(403, 'own');
  const row = { postId: id, userId: me.id };
  if (on) await db.insert(vote).values(row).onConflictDoNothing();
  else await db.delete(vote).where(and(eq(vote.postId, id), eq(vote.userId, me.id)));
  return ok(null);
}

/** The asker marks the answer that helped; the same call again takes the mark away. */
export async function accept(db: Db, me: Me, id: number): Promise<Result<null>> {
  const p = await readablePost(db, me, id);
  if (!p?.threadId) return missing();
  const [head] = await db.select().from(post).where(eq(post.id, p.threadId));
  if (head.authorId !== me.id) return no(403, 'own');
  const on = head.acceptedId !== id;
  await db
    .update(post)
    .set({ acceptedId: on ? id : null })
    .where(eq(post.id, head.id));
  if (on && p.authorId && p.authorId !== me.id)
    await notify(db, [p.authorId], 'accepted_answer', me.id, {
      thread: head.id,
      title: head.title,
    });
  return ok(null);
}

/** The writer takes a post back. A question with answers keeps them, without its own text. */
export async function removeOwn(db: Db, me: Me, id: number): Promise<Result<null>> {
  const [p] = await db.select().from(post).where(eq(post.id, id));
  if (!p || p.authorId !== me.id) return missing();
  await dropPosts(db, [p]);
  return ok(null);
}
export async function dropPosts(db: Db, rows: Post[]) {
  for (const p of rows) {
    if (p.image) await deleteMedia(db, p.image);
    await db.transaction(async (tx) => {
      const [answer] = p.threadId
        ? []
        : await tx
            .select({ id: post.id })
            .from(post)
            .where(
              and(
                eq(post.threadId, p.id),
                or(isNull(post.authorId), ne(post.authorId, p.authorId ?? '')),
              ),
            )
            .limit(1);
      if (answer)
        await tx
          .update(post)
          .set({ authorId: null, title: '', body: '', search: '', image: null })
          .where(eq(post.id, p.id));
      else {
        await tx.update(post).set({ acceptedId: null }).where(eq(post.acceptedId, p.id));
        await tx.delete(post).where(eq(post.id, p.id));
      }
    });
  }
}

// ---- study groups ----

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join('');

export async function groups(db: Db, me: Me) {
  const mine = db
    .select({ id: groupMember.groupId })
    .from(groupMember)
    .where(eq(groupMember.userId, me.id));
  const rows = await db
    .select({ id: studyGroup.id, name: studyGroup.name, members: c })
    .from(studyGroup)
    .innerJoin(groupMember, eq(groupMember.groupId, studyGroup.id))
    .where(inArray(studyGroup.id, mine))
    .groupBy(studyGroup.id)
    .orderBy(studyGroup.name);
  return rows;
}

export async function group(db: Db, me: Me, id: string) {
  const [g] = await db.select().from(studyGroup).where(eq(studyGroup.id, id));
  if (!g || !(await inGroup(db, me, id))) return missing();
  const members = await db
    .select()
    .from(groupMember)
    .where(eq(groupMember.groupId, id))
    .orderBy(groupMember.createdAt);
  const faces = await facesOf(
    db,
    members.map((m) => m.userId),
  );
  return ok({
    id: g.id,
    name: g.name,
    code: g.code,
    owner: g.ownerId === me.id,
    members: members.flatMap((m) => {
      const f = faces.get(m.userId);
      return f ? [{ ...f, owner: m.userId === g.ownerId, me: m.userId === me.id }] : [];
    }),
  });
}

const full = async (db: Tx, me: Me) =>
  (await db.select({ c }).from(groupMember).where(eq(groupMember.userId, me.id)))[0].c >=
  RULES.groupsPerMember;

export async function createGroup(db: Db, me: Me, raw: unknown): Promise<Result<{ id: string }>> {
  const p = z.object({ name: z.string().trim().min(3).max(60) }).safeParse(raw);
  if (!p.success) return no(400, z.flattenError(p.error));
  if (me.mutedUntil) return no(403, 'muted');
  const s = screen(p.data.name);
  if (!s.ok) return s;
  if (s.value.held.length) return no(400, { text: s.value.held }); // a name cannot wait in a queue
  if (await full(db, me)) return no(409, 'limit');
  const id = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(studyGroup).values({ id, name: p.data.name, ownerId: me.id, code: newCode() });
    await tx.insert(groupMember).values({ groupId: id, userId: me.id });
  });
  return ok({ id });
}

/** By code only. Staff may open groups for students but not enter the ones students made. */
export async function joinGroup(db: Db, me: Me, raw: unknown): Promise<Result<{ id: string }>> {
  const p = z.object({ code: z.string().trim().toUpperCase().length(8) }).safeParse(raw);
  if (!p.success) return missing();
  return db.transaction(async (tx) => {
    const [g] = await tx
      .select()
      .from(studyGroup)
      .where(eq(studyGroup.code, p.data.code))
      .for('update'); // two people cannot take the last place
    if (!g) return missing();
    if (await inGroup(tx, me, g.id)) return ok({ id: g.id });
    if (!me.student && (await isStudent(tx as Db, g.ownerId))) return no(403, 'students');
    if ((await blockedEitherWay(tx, me.id, g.ownerId)).any) return missing();
    const [n] = await tx.select({ c }).from(groupMember).where(eq(groupMember.groupId, g.id));
    if (n.c >= RULES.groupSize) return no(409, 'full');
    if (await full(tx, me)) return no(409, 'limit');
    await tx.insert(groupMember).values({ groupId: g.id, userId: me.id });
    return ok({ id: g.id });
  });
}

/** Leaves the group, or lets its owner remove someone (who then needs the new code to come back). */
export async function leaveGroup(
  db: Db,
  me: Me,
  id: string,
  nickname?: string,
): Promise<Result<null>> {
  if (!(await inGroup(db, me, id))) return missing();
  if (!nickname) {
    await leave(db, me.id, id);
    return ok(null);
  }
  const p = await byNickname(db, nickname);
  const [g] = await db.select().from(studyGroup).where(eq(studyGroup.id, id));
  if (g.ownerId !== me.id) return no(403, 'owner');
  if (!p || p.userId === me.id) return missing();
  await leave(db, p.userId, id);
  await db.update(studyGroup).set({ code: newCode() }).where(eq(studyGroup.id, id));
  return ok(null);
}
/** The next member becomes the owner; an empty group disappears. A student never inherits staff's group and the other way round. */
export async function leave(db: Db, userId: string, groupId: string) {
  await db.transaction(async (tx) => {
    const [g] = await tx.select().from(studyGroup).where(eq(studyGroup.id, groupId)).for('update');
    if (!g) return;
    await tx
      .delete(groupMember)
      .where(and(eq(groupMember.groupId, groupId), eq(groupMember.userId, userId)));
    const rest = await tx
      .select({ id: groupMember.userId })
      .from(groupMember)
      .where(eq(groupMember.groupId, groupId))
      .orderBy(groupMember.createdAt);
    if (!rest.length) await tx.delete(studyGroup).where(eq(studyGroup.id, groupId));
    else if (g.ownerId === userId) {
      const people = await peopleOf(tx as Db, [userId, ...rest.map((r) => r.id)]);
      const role = people.get(userId)?.role;
      const next = rest.find((r) => people.get(r.id)?.role === role) ?? rest[0];
      await tx.update(studyGroup).set({ ownerId: next.id }).where(eq(studyGroup.id, groupId));
    }
  });
}

// ---- invitations to a game ----

const inviteInput = z
  .object({
    game: z.enum(['battle', 'escape']),
    code: z.string().regex(/^[A-Z0-9]{4,8}$/),
    friend: z.string().max(20).optional(),
    group: z.string().max(40).optional(),
  })
  .refine((d) => !d.friend !== !d.group);

export async function invite(db: Db, me: Me, raw: unknown): Promise<Result<{ sent: number }>> {
  const p = inviteInput.safeParse(raw);
  if (!p.success) return no(400, z.flattenError(p.error));
  const { game, code, friend, group: groupId } = p.data;
  if (me.mutedUntil) return no(403, 'muted');
  let to: string[] = [];
  if (friend) {
    const f = await byNickname(db, friend);
    if (!f || (await relationOf(db, me.id, f.userId)) !== 'friends') return no(403, 'friends');
    to = [f.userId];
  } else {
    if (!(await inGroup(db, me, groupId!))) return missing();
    const rows = await db
      .select({ id: groupMember.userId })
      .from(groupMember)
      .where(and(eq(groupMember.groupId, groupId!), ne(groupMember.userId, me.id)));
    for (const r of rows) if (!(await blockedEitherWay(db, me.id, r.id)).any) to.push(r.id);
  }
  const allowed = await withinLimit(me, 'invites', async (since) => {
    const r = await db.execute(
      sql`select count(distinct created_at)::int as c from community.notification where from_id = ${me.id} and kind = 'invite' and created_at > ${since.toISOString()}`,
    );
    return (r as unknown as { rows: { c: number }[] }).rows[0].c;
  });
  if (!allowed) return no(409, 'limit');
  await notify(db, to, 'invite', me.id, { game, code });
  return ok({ sent: to.length });
}
