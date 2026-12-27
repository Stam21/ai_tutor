// What the answers of all students say about each exercise, so that authors find broken ones. Groups only, never one student.
import { inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { answerPayload, type AnswerPayload } from '@ai-tutor/content-schema';
import { publishedVersions } from '../content/public';
import type { Db } from '../db';
import { attempt } from './schema';

/** With fewer students nothing is shown: one student could be recognised, and the numbers mean little. */
export const MIN_STUDENTS = 10;

export type Stats = {
  students: number;
  solved: number; // share that was right at the first try
  medianMs: number;
  helped: number; // share that opened a hint or a step first
  fit: number | null; // -1 to 1: do students who are good at the other exercises do better here?
  sameWrong: number; // share of the wrong answers that are the same one
};
export type Flag = 'key' | 'hard' | 'easy' | 'odd';

/** Reasons to look at an exercise. The numbers are rules of thumb until there is real data. */
export function flagsOf(s: Stats): Flag[] {
  const wrong = s.students * (1 - s.solved);
  return [
    ...(s.solved < 0.4 && wrong >= 8 && s.sameWrong >= 0.6 ? (['key'] as const) : []),
    ...(s.students >= 20 && s.solved < 0.1 ? (['hard'] as const) : []),
    ...(s.students >= 20 && s.solved > 0.95 ? (['easy'] as const) : []),
    ...(s.students >= 30 && s.fit !== null && s.fit < 0 ? (['odd'] as const) : []),
  ];
}

const one = (a: AnswerPayload): string => {
  switch (a.type) {
    case 'choices':
      return a.selected.map((i) => `${i + 1}η επιλογή`).join(', ');
    case 'numeric':
      return `${a.value} ${a.unit ?? ''}`.trim();
    case 'true_false':
      return a.value;
    case 'math':
      return a.latex;
    case 'matching':
      return a.pairs.map(([l, r]) => `${l + 1}→${r + 1}`).join(', ');
    case 'fill_blank':
      return a.blanks.join(' | ');
    case 'free_text':
      return ''; // someone's own words are not shown to authors
  }
};
/** The usual wrong answer as text. Empty when it cannot be shown. */
export function answerText(raw: unknown): string {
  const single = answerPayload.safeParse(raw);
  if (single.success) return one(single.data);
  const parts = z.record(z.string(), answerPayload).safeParse(raw);
  if (!parts.success) return '';
  return Object.entries(parts.data)
    .flatMap(([k, a]) => (one(a) ? [`${k}: ${one(a)}`] : []))
    .join(' · ')
    .slice(0, 300);
}

type Row = Stats & { version: number; wrong_answer: unknown };

// shortcut: reads every first attempt on each visit of the page, keep the numbers in a table refreshed at night when it takes over a second.
export async function itemQuality(db: Db, ownerId?: string) {
  const versions = await publishedVersions(db, ownerId);
  if (!versions.size) return [];
  const { rows } = (await db.execute(sql`
    with first as (
      select distinct on (${attempt.userId}, ${attempt.exerciseVersionId})
        ${attempt.userId} as u, ${attempt.exerciseVersionId} as v, ${attempt.correct}::int as ok,
        ${attempt.answer} as answer, ${attempt.timeSpentMs} as ms,
        (${attempt.hintsUsed} + ${attempt.stepsRevealed} > 0)::int as helped
      from ${attempt}
      where ${attempt.correct} is not null and ${inArray(attempt.exerciseVersionId, [...versions.keys()])}
      order by ${attempt.userId}, ${attempt.exerciseVersionId}, ${attempt.createdAt}, ${attempt.id}
    ),
    -- how the student did on everything else
    rest as (
      select *, (sum(ok) over (partition by u) - ok)::float
        / nullif(count(*) over (partition by u) - 1, 0) as others
      from first
    ),
    wrong as (
      select distinct on (v) v, answer, n, sum(n) over (partition by v) as total
      from (select v, answer, count(*) as n from first where ok = 0 group by v, answer) w
      order by v, n desc
    )
    select r.v as version, count(*)::int as students, avg(ok)::float as solved,
      percentile_cont(0.5) within group (order by ms)::float as "medianMs",
      avg(helped)::float as helped, corr(ok, others)::float as fit,
      coalesce(max(w.n) / max(w.total), 0)::float as "sameWrong",
      (array_agg(w.answer))[1] as wrong_answer
    from rest r left join wrong w on w.v = r.v
    group by r.v
    having count(*) >= ${MIN_STUDENTS}
  `)) as unknown as { rows: Row[] };
  return rows
    .map(({ version, wrong_answer, ...stats }) => {
      const flags = flagsOf(stats);
      return {
        ...versions.get(version)!,
        ...stats,
        flags,
        wrongAnswer: flags.includes('key') ? answerText(wrong_answer) : '',
      };
    })
    .sort((a, b) => b.flags.length - a.flags.length || a.solved - b.solved);
}
