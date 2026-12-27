// The numbers the team steers by. Counts of groups only, for administrators.
// shortcut: reads the tables of every module on each visit (2.5 s for a year with 500,000 attempts of 10,000 students in the embedded database on a Raspberry Pi), move to tables filled at night when a visit takes over 5 s.
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { message, post } from '../community/schema';
import type { Db } from '../db';
import { escapePlayer, escapeRun, match, matchAnswer } from '../games/schema';
import { user } from '../identity/schema';
import { entitlement, purchase } from '../marketplace/schema';
import { attempt } from '../practice/schema';
import { dailyActivity } from '../progress/schema';
import { use } from '../tutor/schema';
import { experimentsOn, inTestSql } from './experiment';

export const numbersQuery = z.object({
  days: z.enum(['30', '90', '365']).default('90').transform(Number),
});

export async function numbers(db: Db, days: number, now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Athens' }).format(now);
  const from = sql`(${today}::date - ${days}::int)`;
  const rows = async <T>(q: ReturnType<typeof sql>) =>
    ((await db.execute(q)) as unknown as { rows: T[] }).rows;

  // New students of the period: how far each got, and who still practised on day 1, 7 and 30 or later.
  const newcomers = sql`
    select ${user.id} as id, ${user.createdAt}::date as joined,
      ${user.consentStatus} not in ('needs_profile', 'pending') as ready
    from ${user} where ${user.role} = 'student' and ${user.createdAt} >= ${from}`;
  const [funnel] = await rows<Record<string, number>>(sql`
    with s as (${newcomers}),
    a as (select ${dailyActivity.userId} as id, count(*) as days, max(${dailyActivity.day}) as last
      from ${dailyActivity} group by 1)
    select count(*)::int as joined,
      count(*) filter (where s.ready)::int as ready,
      count(*) filter (where a.days >= 1)::int as tried,
      count(*) filter (where a.days >= 2)::int as returned,
      count(*) filter (where a.days >= 5)::int as regular,
      count(*) filter (where exists (
        select 1 from ${entitlement} where ${entitlement.userId} = s.id))::int as paid,
      ${sql.join(
        [1, 7, 30].map(
          (
            n,
          ) => sql`count(*) filter (where s.joined <= ${today}::date - ${n}::int)::int as ${sql.raw(`of${n}`)},
            count(*) filter (where s.joined <= ${today}::date - ${n}::int and a.last >= s.joined + ${n}::int)::int as ${sql.raw(`kept${n}`)}`,
        ),
        sql`, `,
      )}
    from s left join a on a.id = s.id`);

  const features = await rows<{ feature: string; students: number }>(sql`
    select feature, count(distinct id)::int as students from (
      select 'practice' as feature, ${attempt.userId} as id from ${attempt}
        where ${attempt.sessionId} is not null and ${attempt.createdAt} >= ${from}
      union all select 'battles', ${matchAnswer.userId} from ${matchAnswer}
        join ${match} on ${match.id} = ${matchAnswer.matchId}
        where ${matchAnswer.userId} is not null and ${match.startedAt} >= ${from}
      union all select 'escape', ${escapePlayer.userId} from ${escapePlayer}
        join ${escapeRun} on ${escapeRun.id} = ${escapePlayer.runId}
        where ${escapeRun.finishedAt} >= ${from}
      union all select 'community', ${post.authorId} from ${post}
        where ${post.authorId} is not null and ${post.createdAt} >= ${from}
      union all select 'community', ${message.fromId} from ${message}
        where ${message.fromId} is not null and ${message.createdAt} >= ${from}
      union all select 'explanations', ${use.userId} from ${use} where ${use.day} >= ${from}
      union all select 'market', ${purchase.studentId} from ${purchase} where ${purchase.paidAt} >= ${from}
    ) f group by feature order by students desc, feature`);

  const [now_] = await rows<{ active: number; subscribers: number }>(sql`
    select (select count(distinct ${dailyActivity.userId})::int from ${dailyActivity}
        where ${dailyActivity.day} >= ${from}) as active,
      (select count(distinct ${entitlement.userId})::int from ${entitlement}
        where ${entitlement.validUntil} > ${now}) as subscribers`);

  // Refunds are taken off in the month of the sale.
  const kept = sql`${purchase.status} in ('paid', 'disputed')`;
  const [money] = await rows<{
    sales: number;
    cents: number;
    feeCents: number;
    refunds: number;
  }>(sql`
    select count(*) filter (where ${kept})::int as sales,
      coalesce(sum(${purchase.amountCents}) filter (where ${kept}), 0)::int as cents,
      coalesce(sum(${purchase.feeCents}) filter (where ${kept}), 0)::int as "feeCents",
      count(*) filter (where ${purchase.status} = 'refunded')::int as refunds
    from ${purchase} where ${purchase.paidAt} >= ${from}`);

  const months = await rows<{
    month: string;
    students: number;
    exercises: number;
    cents: number;
  }>(sql`
    with m as (select generate_series(date_trunc('month', ${today}::date) - interval '11 months',
      date_trunc('month', ${today}::date), interval '1 month')::date as d),
    a as (select date_trunc('month', ${dailyActivity.day})::date as d,
        count(distinct ${dailyActivity.userId})::int as students, sum(${dailyActivity.attempts})::int as exercises
      from ${dailyActivity} where ${dailyActivity.day} > ${today}::date - 400 group by 1),
    p as (select date_trunc('month', ${purchase.paidAt})::date as d, sum(${purchase.amountCents})::int as cents
      from ${purchase} where ${kept} group by 1)
    select to_char(m.d, 'YYYY-MM') as month, coalesce(a.students, 0) as students,
      coalesce(a.exercises, 0) as exercises, coalesce(p.cents, 0) as cents
    from m left join a on a.d = m.d left join p on p.d = m.d order by m.d`);

  return {
    ...{ days, funnel, features, ...now_, money, months },
    test: experimentsOn() ? await compare(rows, from) : null,
  };
}

/** Exercises per active student, with and without the feature. `sure` = the difference is larger than chance explains (95%). */
async function compare(
  rows: <T>(q: ReturnType<typeof sql>) => Promise<T[]>,
  from: ReturnType<typeof sql>,
) {
  const got = await rows<{ on: boolean; students: number; mean: number; variance: number }>(sql`
    select ${inTestSql('suggestions', sql`id`)} as on, count(*)::int as students,
      avg(n)::float as mean, coalesce(var_samp(n), 0)::float as variance
    from (select ${dailyActivity.userId} as id, sum(${dailyActivity.attempts}) as n
      from ${dailyActivity} where ${dailyActivity.day} >= ${from} group by 1) x
    group by 1`);
  const side = (on: boolean) => {
    const r = got.find((x) => x.on === on);
    return { students: r?.students ?? 0, mean: r?.mean ?? 0, variance: r?.variance ?? 0 };
  };
  const [a, b] = [side(true), side(false)];
  const error = Math.sqrt(a.variance / a.students + b.variance / b.students);
  return {
    ...{ withIt: { students: a.students, mean: a.mean } },
    ...{ without: { students: b.students, mean: b.mean } },
    sure: a.students >= 30 && b.students >= 30 && Math.abs(a.mean - b.mean) > 1.96 * error,
  };
}
