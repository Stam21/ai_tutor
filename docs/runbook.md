# Runbook: when something is wrong

Setup of the services: `docs/deploy.md`. Rules of the community: `docs/community.md`. Marketplace: `docs/marketplace.md`.

## Targets and alerts

| What                      | Target                 | Where to look                                                                |
| ------------------------- | ---------------------- | ---------------------------------------------------------------------------- |
| API answers               | 99.9% of the month     | An uptime monitor on `https://<web>/api/health`, every minute, alert after 3 |
| API speed                 | 95% under 300 ms       | Render > metrics                                                             |
| Errors                    | under 0.1% of requests | Sentry, alert on a new issue and on more than 20 events in 5 minutes         |
| Events waiting            | under 10 minutes old   | `oldestUnrelayedEventAgeSeconds` in `/api/health` (only with ClickHouse)     |
| Database size and backups | under 80% full         | Supabase > Reports, Supabase > Backups                                       |

None of these alerts exists yet: they need the production accounts. Decide who gets them, and who is second, before launch.

## First five minutes

1. Open `/voitheia`. Its "Κατάσταση" box asks the API directly.
2. Look at what changed last: GitHub > Actions > Deploy, then the Events of the service on Render or Vercel.
3. If it started with a deploy, roll back (`docs/deploy.md`, Roll back). Look for the reason afterwards.
4. Tell people what you know, also when you know little.

## What to do

| Signs                                                   | Likely reason                       | Do                                                                                                                                                                                                                |
| ------------------------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every page says something went wrong, `/api/health` 5xx | The API or the database is down     | Render > logs. "Connection" errors: check Supabase status and that `DATABASE_URL` uses port 5432. Otherwise restart the API.                                                                                      |
| The API does not start after a deploy                   | A failed migration or a missing key | The log names it. Migrations only go forward: fix with a new commit.                                                                                                                                              |
| Everything is slow                                      | One heavy query, or too much load   | Supabase > Query Performance, sort by total time. Then more memory or a larger database plan. A second API instance works: the background workers are safe to run twice, and Redis holds the sessions and limits. |
| Nobody can sign in, other pages work                    | Redis, or the sign-in limit         | Upstash: is the monthly quota used up? Students see "Πολλές προσπάθειες" when a whole school shares one address (40 a minute).                                                                                    |
| Battles do not start                                    | The game server is down             | `https://<game-server>/health`, then restart. Running matches become void and ratings do not change.                                                                                                              |
| Formula answers are refused                             | The math grader is down             | Restart `ai-tutor-math-grader`. Other answer types keep working.                                                                                                                                                  |
| No emails arrive                                        | Resend                              | Resend > Logs. The API logs `[email] resend failed` with the status, never the address.                                                                                                                           |
| Paid, but no subscription                               | The Stripe webhook failed           | Stripe > Developers > Webhooks > resend the event. A repeated event is ignored, so resending is safe.                                                                                                             |
| AI explanations cost too much                           | More use than planned               | Lower `AI_DAILY_MAX`, or remove `ANTHROPIC_API_KEY`: the buttons disappear.                                                                                                                                       |
| The marketplace or the community has to stop            | A legal or safety problem           | `MARKETPLACE=off` or `COMMUNITY=off` on the API. The data stays. Buyers lose access while the marketplace is off, so write to them.                                                                               |

## Someone may be in danger

A moderator sees it first in the queue. Follow `docs/community.md`. When life is at risk, call 112 with what we know. Do not wait for a meeting.

## Personal data leaked, or may have

1. Stop the leak: turn the feature off or roll back. Keep the logs.
2. Write down when it was noticed, which data, how many people, how many of them minors.
3. The data protection authority (ΑΠΔΠΧ, dpa.gr) must be told **within 72 hours** of noticing, unless there is no risk for people. High risk: tell the people too, and the parents of minors. Call the lawyer on the first day.
4. Change every secret that may have been seen. A new `BETTER_AUTH_SECRET` signs everyone out.

## Restore the database (practise it once before launch, then every six months)

Target: lose at most 5 minutes of data (needs point-in-time recovery, a paid Supabase option; daily backups alone lose up to a day), back within 1 hour.

1. Write down the time of the damage. Stop the API service so nothing new is written.
2. Supabase > Backups > restore to a **new** project, at a time before the damage.
3. Check it: `select max(created_at) from practice.attempt;` and `select count(*) from identity."user";`.
4. Point `DATABASE_URL` at the new project. Start the API. Sign in, solve one exercise.
5. Accounts deleted between the backup and the damage are back: delete them again. The API's log has a line `account erased` with the id of each. Write down how long everything took.

## Load tests

- **API:** GitHub > Actions > API load test. Students practising against Postgres with half a million attempts. It fails above 300 ms (95%) or 0.1% errors, and lists the slowest queries.
- **What one API process can do:** measured on a small shared GitHub runner. 600 students practising at once: 95% of answers under 25 ms. 2,000 at once: no errors, but it stops at 470 to 570 requests a second, most answers take 2 to 5 seconds and the slowest took 29. One process uses one processor core, so add API instances before the exam season.
- **Battles:** GitHub > Actions > Game server load test.
- A runner is one small machine. The test for the exam season (20,000 at once) has to run against staging with production sizes.

## Calendar

- **April to June:** most traffic of the year. Larger plans from 1 April.
- **From 20 May to the end of the Πανελλαδικές:** bug fixes only, no new features.
- **September:** new school year, many sign-ups in few days.
