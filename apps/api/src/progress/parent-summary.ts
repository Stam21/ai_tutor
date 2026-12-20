import { and, eq, gt, gte } from 'drizzle-orm';
import type { Db } from '../db';
import { objectiveDescriptions } from '../curriculum/curriculum';
import { namesOf } from '../identity/directory';
import { parentsWithChildren } from '../identity/parent';
import type { SendEmail } from '../identity/email';
import { dailyActivity, mastery } from './schema';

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
  const active = new Set(rows.filter((r) => r.attempts > 0).map((r) => r.day));
  const from = dayBefore(today, 6);
  const week = rows.filter((r) => r.day >= from && r.day <= today);
  let streak = 0;
  for (let d = active.has(today) ? today : dayBefore(today, 1); active.has(d); d = dayBefore(d, 1))
    streak++;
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

/** One email per parent, only about that parent's own linked children. */
export async function sendWeeklyDigest(db: Db, sendEmail: SendEmail, now = new Date()) {
  const parents = await parentsWithChildren(db);
  for (const p of parents) {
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
  }
  return parents.length;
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

// shortcut: in-process minute timer, fires on every API instance and is lost on restart; move to a scheduled job (EventBridge) before running >1 instance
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
