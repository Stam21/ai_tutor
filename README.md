# Πανελλαδικές Prep

Plan: [`sprints/`](sprints/README.md). Architecture: [`sprints/00-architecture.md`](sprints/00-architecture.md).

## Run locally

Needs Node 24+. No Docker needed: without `DATABASE_URL` the API uses embedded Postgres (PGlite) in `apps/api/.pglite`.

```sh
npm install
npm run dev        # API on :4000, web on :3000 (web proxies /api/* to the API)
npm test           # API tests, incl. sign-up → parent consent on embedded Postgres
npm run typecheck
```

Emails (e.g. the parent consent link) are printed in the API console in dev.

## E2E

`npm run test:e2e -w web` (Playwright) starts the API, the web app and the math grader. The grader needs `pip install -r apps/math-grader/requirements.txt`; without it the math specs skip and print the start command (`cd apps/math-grader && python3 -m uvicorn service:app --port 8099`). Screenshots go to the git-ignored `apps/web/.e2e/screenshots/`.

## Layout

```
apps/api        NestJS modular monolith (identity module: Better Auth + parent consent)
apps/web        Next.js PWA, Greek UI
packages/i18n   Greek strings (el-GR)
apps/api/drizzle  SQL migrations; after editing a schema: npm run db:generate -w api
```
