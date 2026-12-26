// Push and email about notices the member has not read in the app yet. Off until the member turns a topic on.
import { sendNotification } from 'web-push';
import { and, eq, exists, gt, inArray, isNull, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Result } from '../content/exercises';
import type { Db } from '../db';
import { emailsOf } from '../identity/directory';
import type { SendEmail } from '../identity/email';
import { c, no, ok, type Me, type NoticeKind } from './members';
import { notification, outsidePrefs, pushDevice } from './schema';

const TOPICS = ['messages', 'friends', 'answers', 'invites', 'moderation'] as const;
type Topic = (typeof TOPICS)[number];
const TOPIC: Record<NoticeKind, Topic> = {
  message: 'messages',
  friend_request: 'friends',
  friend_accepted: 'friends',
  reply: 'answers',
  accepted_answer: 'answers',
  invite: 'invites',
  approved: 'moderation',
  removed: 'moderation',
  strike: 'moderation',
  mute: 'moderation',
  ban: 'moderation',
  restored: 'moderation',
  report_closed: 'moderation',
};
// No names and nothing that was written: others may see the screen or the mailbox.
const TEXT: Record<Topic, string> = {
  messages: 'Έχεις νέο μήνυμα.',
  friends: 'Έχεις νέα για τους φίλους σου.',
  answers: 'Υπάρχει απάντηση σε κάτι που έγραψες.',
  invites: 'Σε προσκαλούν σε παιχνίδι.',
  moderation: 'Υπάρχει απόφαση συντονιστή που σε αφορά.',
};
const TITLE = 'Πανελλαδικές Prep: νέα από την κοινότητα';
const PAGE = '/koinotita/eidopoiiseis';

const MAX_DEVICES = 10;
const NEW: Omit<typeof outsidePrefs.$inferInsert, 'userId' | 'savedAt'> = {
  ...{ push: [], email: [], quietFrom: 22, quietTo: 8 },
};

const topics = z
  .array(z.enum(TOPICS))
  .max(TOPICS.length)
  .transform((t) => [...new Set(t)]);
const hour = z.number().int().min(0).max(23);
const prefsInput = z.object({ push: topics, email: topics, quietFrom: hour, quietTo: hour });

export async function outsideOf(db: Db, me: Me) {
  const [p] = await db.select().from(outsidePrefs).where(eq(outsidePrefs.userId, me.id));
  const { push, email, quietFrom, quietTo } = p ?? NEW;
  return { push, email, quietFrom, quietTo, key: process.env.VAPID_PUBLIC_KEY || null };
}

export async function saveOutside(
  db: Db,
  me: Me,
  raw: unknown,
  now = new Date(),
): Promise<Result<null>> {
  const p = prefsInput.safeParse(raw);
  if (!p.success) return no(400, z.flattenError(p.error));
  const set = { ...p.data, savedAt: now };
  await db
    .insert(outsidePrefs)
    .values({ userId: me.id, ...set })
    .onConflictDoUpdate({ target: outsidePrefs.userId, set });
  return ok(null);
}

/** The API posts to this address, so only the push services of the browsers are accepted. */
const PUSH_HOSTS =
  /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
const endpoint = z
  .url()
  .max(1000)
  .refine((u) => {
    const { protocol, host } = new URL(u);
    return protocol === 'https:' && PUSH_HOSTS.test(host);
  });
const key = z.string().regex(/^[\w-]{16,200}={0,2}$/);
const deviceInput = z.object({ endpoint, keys: z.object({ p256dh: key, auth: key }) });

export async function addDevice(db: Db, me: Me, raw: unknown): Promise<Result<null>> {
  const p = deviceInput.safeParse(raw);
  if (!p.success) return no(400, z.flattenError(p.error));
  const [n] = await db.select({ c }).from(pushDevice).where(eq(pushDevice.userId, me.id));
  if (n.c >= MAX_DEVICES) return no(409, 'limit');
  const row = { userId: me.id, keys: p.data.keys };
  // a shared computer belongs to the member who turned this on last
  await db
    .insert(pushDevice)
    .values({ endpoint: p.data.endpoint, ...row })
    .onConflictDoUpdate({ target: pushDevice.endpoint, set: row });
  return ok(null);
}

export async function dropDevice(db: Db, me: Me, raw: unknown): Promise<Result<null>> {
  const p = z.object({ endpoint: z.string().max(1000) }).safeParse(raw);
  if (!p.success) return no(400, z.flattenError(p.error));
  await db
    .delete(pushDevice)
    .where(and(eq(pushDevice.endpoint, p.data.endpoint), eq(pushDevice.userId, me.id)));
  return ok(null);
}

type Device = typeof pushDevice.$inferSelect;
export type SendPush = (d: Device, body: string) => Promise<'sent' | 'gone'>;
/** Does nothing until the VAPID keys are set. */
export const webPush: SendPush = async (d, body) => {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return 'sent';
  try {
    await sendNotification({ endpoint: d.endpoint, keys: d.keys }, body, {
      vapidDetails: { publicKey, privateKey, subject },
      ...{ TTL: 24 * 3600, timeout: 10_000 },
    });
    return 'sent';
  } catch (e) {
    if ([404, 410].includes((e as { statusCode?: number }).statusCode ?? 0)) return 'gone';
    throw e;
  }
};

const greekHour = (t: Date) =>
  Number(
    new Intl.DateTimeFormat('en-GB', {
      ...{ timeZone: 'Europe/Athens', hour: 'numeric', hourCycle: 'h23' },
    }).format(t),
  );
export const isQuiet = (from: number, to: number, h: number) =>
  from <= to ? h >= from && h < to : h >= from || h < to;

/**
 * One round, every minute. All waiting notices of a member become one push and at most one email an hour.
 * Notices are claimed first, so several API processes never send the same one twice; a failed send is not repeated.
 */
export async function sendOutside(
  db: Db,
  send: { email: SendEmail; push: SendPush },
  now = new Date(),
) {
  const waiting = and(
    isNull(notification.outsideAt),
    isNull(notification.readAt),
    gt(notification.createdAt, new Date(+now - 24 * 36e5)),
    lt(notification.createdAt, new Date(+now - 30_000)), // a moment to read it in the app
    gt(notification.createdAt, outsidePrefs.savedAt), // nothing from before it was turned on
  );
  // shortcut: at most 500 members a minute, send in parallel batches when more are waiting
  const members = await db
    .select()
    .from(outsidePrefs)
    .where(
      and(
        sql`cardinality(${outsidePrefs.push}) + cardinality(${outsidePrefs.email}) > 0`,
        exists(
          db
            .select({ id: notification.id })
            .from(notification)
            .where(and(eq(notification.userId, outsidePrefs.userId), waiting)),
        ),
      ),
    )
    .limit(500);
  const hourNow = greekHour(now);
  const awake = members.filter((m) => !isQuiet(m.quietFrom, m.quietTo, hourNow));
  const ids = awake.map((m) => m.userId);
  const emails = await emailsOf(db, ids);
  const devices = ids.length
    ? await db.select().from(pushDevice).where(inArray(pushDevice.userId, ids))
    : [];
  for (const m of awake) {
    const claimed = await db
      .update(notification)
      .set({ outsideAt: now })
      .where(
        and(
          eq(notification.userId, m.userId),
          isNull(notification.outsideAt),
          isNull(notification.readAt),
          gt(notification.createdAt, new Date(Math.max(+m.savedAt, +now - 24 * 36e5))),
          lt(notification.createdAt, new Date(+now - 30_000)),
        ),
      )
      .returning({ kind: notification.kind });
    const about = (wanted: string[]) =>
      TOPICS.filter(
        (t) => wanted.includes(t) && claimed.some((n) => TOPIC[n.kind as NoticeKind] === t),
      )
        .map((t) => TEXT[t])
        .join('\n');
    const failed = (how: string) => (e: Error) => console.error(`[outside] ${how}:`, e.message);

    const push = about(m.push);
    if (push)
      for (const d of devices.filter((x) => x.userId === m.userId)) {
        const r = await send
          .push(d, JSON.stringify({ title: TITLE, body: push, url: PAGE }))
          .catch(failed('push'));
        if (r === 'gone') await db.delete(pushDevice).where(eq(pushDevice.endpoint, d.endpoint));
      }
    const text = about(m.email);
    const to = emails.get(m.userId);
    if (!text || !to || (m.emailedAt && +now - +m.emailedAt < 36e5)) continue;
    await db.update(outsidePrefs).set({ emailedAt: now }).where(eq(outsidePrefs.userId, m.userId));
    const link = `${process.env.WEB_URL ?? 'http://localhost:3000'}${PAGE}`;
    await send
      .email(to, TITLE, `${text}\n\n${link}\n\nΣτην ίδια σελίδα αλλάζεις ή κλείνεις αυτά τα email.`)
      .catch(failed('email'));
  }
}
