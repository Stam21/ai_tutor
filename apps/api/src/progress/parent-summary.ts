import { and, eq, gt, gte } from 'drizzle-orm';
import type { Db } from '../db';
import { objectiveDescriptions } from '../curriculum/curriculum';
import { namesOf } from '../identity/directory';
import { parentsWithChildren } from '../identity/parent';
import type { SendEmail } from '../identity/email';
import { streakOf } from './dashboard';
import { dailyActivity, digestSent, mastery } from './schema';

const athensDay = (t: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Athens' }).format(t);
const dayBefore = (d: string, n: number) =>
  new Date(Date.parse(`${d}T12:00:00Z`) - n * 864e5).toISOString().slice(0, 10);

/** Last 7 Athens days (today included) for one student. Caller must have checked isParentOf. */
export async function weeklySummary(db: Db, studentId: string, now = new Date()) {
  const today = athensDay(now);
  // shortcut: streak looks back 60 days only, raise if longer streaks matter
  const rows = await db
    .select()
    .from(dailyActivity)
    .where(and(eq(dailyActivity.userId, studentId), gte(dailyActivity.day, dayBefore(today, 59))));
  const from = dayBefore(today, 6);
  const week = rows.filter((r) => r.day >= from && r.day <= today);
  const streak = streakOf(
    rows.filter((r) => r.ms > 0 || r.attempts > 0).map((r) => r.day),
    now,
  );
  const m = await db.select().from(mastery).where(eq(mastery.userId, studentId));
  const att = m.reduce((s, r) => s + r.attempts, 0);
  const weak = await db
    .select()
    .from(mastery)
    .where(and(eq(mastery.userId, studentId), gt(mastery.attempts, 0)))
    .orderBy(mastery.pKnown)
    .limit(3);
  const descs = await objectiveDescriptions(
    db,
    weak.map((w) => w.objectiveId),
  );
  return {
    minutesStudied: Math.round(week.reduce((s, r) => s + r.ms, 0) / 60000),
    attempts: week.reduce((s, r) => s + r.attempts, 0),
    // shortcut: accuracy is all-time (mastery keeps no per-day correct count), add a daily column to make it weekly
    accuracy: att ? Math.round((m.reduce((s, r) => s + r.correct, 0) / att) * 100) : null,
    streak,
    weakObjectives: weak.map((w) => ({
      objectiveId: w.objectiveId,
      description: descs.get(w.objectiveId) ?? '',
      explanation: `Εκτιμώμενη γνώση ${Math.round(w.pKnown * 100)}% μετά από ${w.attempts} προσπάθειες· χρειάζεται περισσότερη εξάσκηση.`,
    })),
  };
}

/** ISO 8601 week of the Athens date, e.g. 2026-W51. */
export function isoWeek(now: Date) {
  const d = new Date(athensDay(now) + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7)); // Thursday of this week decides the year
  const week = Math.ceil(((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** One email per parent and ISO week, only about that parent's own linked children. Returns the number sent. */
export async function sendWeeklyDigest(db: Db, sendEmail: SendEmail, now = new Date()) {
  const parents = await parentsWithChildren(db);
  const week = isoWeek(now);
  let sent = 0;
  for (const p of parents) {
    // shortcut: a crash between claim and send loses that week's digest, upgrade with a claimed/sent status and a sweep of stale claims
    // claim first (insert-or-skip): a restart or a second instance finds the row and sends nothing
    const claim = await db
      .insert(digestSent)
      .values({ parentId: p.parentId, week })
      .onConflictDoNothing()
      .returning({ parentId: digestSent.parentId });
    if (!claim.length) continue;
    try {
      const names = await namesOf(db, p.childIds);
      const parts: string[] = [];
      for (const id of p.childIds) {
        const s = await weeklySummary(db, id, now);
        parts.push(
          `${names.get(id) ?? 'Μαθητής'}: ${s.minutesStudied} λεπτά μελέτης, ${s.attempts} προσπάθειες, ` +
            `ακρίβεια ${s.accuracy ?? '-'}%, σερί ${s.streak} ημέρες.` +
            (s.weakObjectives.length
              ? `\n  Να δουλέψει: ${s.weakObjectives.map((w) => w.description).join(' | ')}`
              : ''),
        );
      }
      await sendEmail(
        p.email,
        'Εβδομαδιαία σύνοψη προόδου',
        `Η εβδομάδα του παιδιού σας:\n\n${parts.join('\n\n')}`,
      );
      sent++;
    } catch (e) {
      await db
        .delete(digestSent)
        .where(and(eq(digestSent.parentId, p.parentId), eq(digestSent.week, week))); // release so a later run retries
      throw e;
    }
  }
  return sent;
}

const athensParts = (t: Date) =>
  Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Athens',
      hourCycle: 'h23',
      weekday: 'short',
      hour: 'numeric',
    })
      .formatToParts(t)
      .map((x) => [x.type, x.value]),
  );

// shortcut: in-process minute timer, is lost on restart (sends are deduplicated per parent and week, so several instances are safe); move to a scheduled job (EventBridge) before running >1 instance
export function startDigestTimer(db: Db, sendEmail: SendEmail) {
  let last = '';
  const t = setInterval(() => {
    const now = new Date();
    const p = athensParts(now);
    const key = athensDay(now);
    if (p.weekday === 'Sun' && p.hour === '18' && last !== key) {
      last = key;
      sendWeeklyDigest(db, sendEmail, now).catch((e) => console.error('[digest]', e));
    }
  }, 60_000);
  t.unref();
  return () => clearInterval(t);
}
