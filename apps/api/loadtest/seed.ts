// Fills an empty Postgres (after `npm run bank:import`) with students and a school year of attempts, and writes
// what practice.js needs. Never point it at a database with real students.
import { createHmac } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { answerOf, type AnswerSpec } from '@ai-tutor/content-schema';
import pg from 'pg';

const STUDENTS = Number(process.env.STUDENTS ?? 5000);
const ATTEMPTS = Number(process.env.ATTEMPTS ?? 500_000);
const secret = process.env.BETTER_AUTH_SECRET!;
const db = new pg.Client(process.env.DATABASE_URL);
await db.connect();
const { rows: people } = await db.query('select count(*)::int n from identity."user"');
if (people[0].n > 10) throw new Error('this database already has users');

await db.query(
  `update content.exercise_version set published_at = now() where published_at is null`,
);
await db.query(`update content.exercise e set status = 'published', current_version_id =
  (select max(id) from content.exercise_version v where v.exercise_id = e.id)`);
await db.query(
  `insert into identity."user" (id, name, email, email_verified, birth_date, school_type, school_class, orientation_group)
   select 'load-' || i, 'Load ' || i, 'load-' || i || '@example.com', true, '2009-01-01', 'GEL', 'C', 'sciences'
   from generate_series(1, $1::int) i`,
  [STUDENTS],
);
await db.query(
  `insert into identity.session (id, token, expires_at, user_id)
   select 's-' || i, 'load-token-' || i, now() + interval '1 day', 'load-' || i from generate_series(1, $1::int) i`,
  [STUDENTS],
);
// The shape of real use: some students practise far more than others, over 200 days.
await db.query(
  `insert into practice.attempt (user_id, exercise_version_id, idempotency_key, answer, correct, time_spent_ms, created_at)
   select 'load-' || (1 + floor(power(random(), 2) * $2::int))::int, v.ids[1 + floor(random() * array_length(v.ids, 1))::int],
     'seed-' || i, '{}', random() < 0.6, 60000, now() - random() * interval '200 days'
   from generate_series(1, $1::int) i, (select array_agg(current_version_id) ids from content.exercise) v`,
  [ATTEMPTS, STUDENTS],
);
await db.query(
  `insert into progress.daily_activity (user_id, day, ms, attempts)
   select user_id, created_at::date, sum(time_spent_ms), count(*) from practice.attempt group by 1, 2`,
);
await db.query(
  `insert into progress.xp_ledger (user_id, event_id, xp, created_at)
   select user_id, 'seed:' || id, 10, created_at from practice.attempt`,
);
await db.query(
  `insert into progress.mastery (user_id, objective_id, p_known, attempts, correct)
   select distinct a.user_id, o.objective_id, random(), 5, 3 from practice.attempt a
   join content.exercise_version v on v.id = a.exercise_version_id
   join content.exercise_objective o on o.exercise_id = v.exercise_id
   on conflict do nothing`,
);
await db.query('analyze');

const { rows } = await db.query(
  `select e.id, v.id version, v.answer_spec spec from content.exercise e
   join content.exercise_version v on v.id = e.current_version_id where not 'battle' = any(e.tags)`,
);
// Formulas are graded by another service: this test is about the API and the database.
const exercises = rows.flatMap(
  (r: { id: number; version: number; spec: Record<string, AnswerSpec> }) => {
    const answers = Object.entries(r.spec).map(([k, s]) => [k, answerOf(s)] as const);
    return answers.every(([, a]) => a)
      ? [{ id: r.id, version: r.version, answers: Object.fromEntries(answers) }]
      : [];
  },
);
const cookies = Array.from({ length: STUDENTS }, (_, i) => {
  const token = `load-token-${i + 1}`;
  const sign = createHmac('sha256', secret).update(token).digest('base64');
  return `better-auth.session_token=${encodeURIComponent(`${token}.${sign}`)}`;
});
writeFileSync(new URL('data.json', import.meta.url), JSON.stringify({ cookies, exercises }));
console.log(`${STUDENTS} students, ${ATTEMPTS} attempts, ${exercises.length} exercises to solve`);
await db.end();
