# Deploy (free tiers)

Stack: Supabase Postgres, Upstash Redis, Render (api + game-server + math-grader), Vercel (web), Resend, Cloudflare DNS, Stripe, Sentry.
Variable names, meaning and required/optional: `apps/api/.env.example`, `apps/web/.env.example`, `apps/math-grader/.env.example`, `apps/game-server/.env.example`. Never commit values.

## How a change reaches users

1. A PR merges to `main` (needs the `ci-ok` check).
2. CI runs on `main`. When it passes, `.github/workflows/deploy.yml` moves the `staging` branch to that commit. A commit with failing CI never gets there.
3. Render and Vercel follow the `staging` branch and deploy it.
4. **Promote:** GitHub > Actions > Deploy > Run workflow. It moves the `production` branch to the commit staging runs (or to an older one you name, as long as it has been on staging and is ahead of production). Production services follow that branch.

Set the repository variables `STAGING_URL` and `PRODUCTION_URL` (web origins, no trailing slash) so the workflow also waits until `/api/health` reports the new `commit`.

**Roll back**

| Service | How                                                                                                                    |
| ------- | ---------------------------------------------------------------------------------------------------------------------- |
| Vercel  | Deployments > the previous one > Instant Rollback                                                                      |
| Render  | the service > Events > the previous deploy > Rollback (this also turns auto-deploy off: turn it back on after the fix) |

Database migrations only go forward. Rolling back past a migration leaves the newer schema in place, so fix forward with a new commit instead.

Staging and production each need their own Supabase project, Upstash database and secrets.

## Supabase (Postgres only; auth stays Better Auth)

- New project in an EU region.
- `DATABASE_URL` = the **session pooler** string (port 5432) or the direct connection, plus `?sslmode=require`.
- Do **not** use the transaction pooler (port 6543): migrations and prepared statements need a session.
- Migrations run at API boot (`createDb`). `pg_trgm` is created by migration `0011_lyrical_cammi.sql`, nothing to enable by hand.

## Upstash

- Create a Redis database (EU). Set its `rediss://` URL as `REDIS_URL` on the API (sessions and sign-in limits: 40 a minute per address, 10 a minute per email).

## Render

- New > Blueprint, pick this repo and the branch `staging` (a second Blueprint on `production` for production): `render.yaml` creates `ai-tutor-api`, `ai-tutor-game-server` and `ai-tutor-math-grader` (Docker). Health checks: `/api/health`, `/health`.
- Fill every `sync: false` variable in the dashboard (see `apps/api/.env.example`).
- `MATH_GRADER_TOKEN`: same random value on both services. `MATH_GRADER_URL`: the grader's public `https://...onrender.com` URL (free tier has no private network).
- A free instance sleeps when idle, which pauses the in-process outbox workers and the weekly digest timer: fine for staging, use a paid instance for production.
- Media: set `S3_BUCKET` and AWS keys (for Supabase Storage also `S3_ENDPOINT`, `S3_PUBLIC_URL` (required whenever `S3_ENDPOINT` is set), `S3_REGION`; keys are the Supabase S3 access keys); otherwise files go to the instance's ephemeral disk.

### Game server (quiz battles)

- Browsers connect to it directly, not through Vercel. On the API set `GAME_SERVER_URL` to its public `https://` address. On the game server set `API_URL` to the API's address. `GAME_SERVER_SECRET` has the same random value (32+ characters) on both.
- Without these variables battles answer 503 and the rest of the app works.
- A free instance sleeps when idle and takes about a minute to wake: the first player of the day waits.
- A deploy or restart ends running matches: they become void, players are told, ratings do not change.
- **One process is enough at first** (load test: 1,000 concurrent battles, `npm run loadtest -w game-server`). For more, run several services with the same `REDIS_URL`, each with its own hostname in `PUBLIC_ADDRESS` (no scheme): a player must reach the process that holds their room. Not tried yet with real services.

## Vercel

- Import the repo. Settings > Git > Production Branch = `production`; assign the staging domain to the `staging` branch.
- Root Directory `apps/web` (keep "include source files outside the root" on). `apps/web/vercel.json` installs and builds from the monorepo root.
- Env, separately for Production and Preview: `API_URL` = that environment's Render API URL (used by the `/api/*` rewrite at build time), optional `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`. For Production also `WEB_URL` = the final web origin: until it is set, `robots.txt` keeps search engines out.

## Resend

- Add and verify the sending domain (DNS records in Cloudflare). Set `RESEND_API_KEY` and `EMAIL_FROM` on the API: it does not start in production without them.

## Cloudflare + Namecheap

- Namecheap: set the domain's nameservers to the two Cloudflare ones.
- Cloudflare DNS: `www`/apex CNAME to Vercel, `api` CNAME to the Render service, Resend records. Use "DNS only" (grey cloud) for Vercel and Render records so they issue their own certificates.
- Set `WEB_URL` on the API to the final web origin.

## Stripe

- Webhook endpoint `https://<api-host>/api/billing/webhook`; copy its signing secret to `STRIPE_WEBHOOK_SECRET`. `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID` from the dashboard (test mode until launch).

## Sentry

- One project for api and one for web; set `SENTRY_DSN` (api, web) and `NEXT_PUBLIC_SENTRY_DSN` (web).
