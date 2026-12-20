# Deploy (free tiers)

Stack: Supabase Postgres, Upstash Redis, Render (api + math-grader), Vercel (web), Resend, Cloudflare DNS, Stripe, Sentry.
Variable names, meaning and required/optional: `apps/api/.env.example`, `apps/web/.env.example`, `apps/math-grader/.env.example`. Never commit values.

Note: the code does not read any Upstash or Resend variable yet (no Redis or email code on main). Create the accounts now; add the variables when those features land.

## Supabase (Postgres only; auth stays Better Auth)

- New project in an EU region.
- `DATABASE_URL` = the **session pooler** string (port 5432) or the direct connection, plus `?sslmode=require`.
- Do **not** use the transaction pooler (port 6543): migrations and prepared statements need a session.
- Migrations run at API boot (`createDb`). `pg_trgm` is created by migration `0011_lyrical_cammi.sql`, nothing to enable by hand.

## Upstash

- Create a Redis database (EU). Keep the URL/token for when the code uses it.

## Render

- New > Blueprint, pick this repo: `render.yaml` creates `ai-tutor-api` and `ai-tutor-math-grader` (Docker). Health check: `/api/health`.
- Fill every `sync: false` variable in the dashboard (see `apps/api/.env.example`).
- `MATH_GRADER_TOKEN`: same random value on both services. `MATH_GRADER_URL`: the grader's public `https://...onrender.com` URL (free tier has no private network).
- A free instance sleeps when idle, which pauses the in-process outbox workers and the weekly digest timer: fine for staging, use a paid instance for production.
- Media: set `S3_BUCKET` and AWS keys (for Supabase Storage also `S3_ENDPOINT`, `S3_PUBLIC_URL` (required whenever `S3_ENDPOINT` is set), `S3_REGION`; keys are the Supabase S3 access keys); otherwise files go to the instance's ephemeral disk.

## Vercel

- Import the repo, Root Directory `apps/web` (keep "include source files outside the root" on). `apps/web/vercel.json` installs and builds from the monorepo root.
- Env: `API_URL` = the Render API URL (used by the `/api/*` rewrite at build time), optional `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`.

## Resend

- Add and verify the sending domain (DNS records in Cloudflare). Create an API key; store it for when email is wired in.

## Cloudflare + Namecheap

- Namecheap: set the domain's nameservers to the two Cloudflare ones.
- Cloudflare DNS: `www`/apex CNAME to Vercel, `api` CNAME to the Render service, Resend records. Use "DNS only" (grey cloud) for Vercel and Render records so they issue their own certificates.
- Set `WEB_URL` on the API to the final web origin.

## Stripe

- Webhook endpoint `https://<api-host>/api/billing/webhook`; copy its signing secret to `STRIPE_WEBHOOK_SECRET`. `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID` from the dashboard (test mode until launch).

## Sentry

- One project for api and one for web; set `SENTRY_DSN` (api, web) and `NEXT_PUBLIC_SENTRY_DSN` (web).
