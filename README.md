# Πανελλαδικές Prep

Plan: [`sprints/`](sprints/README.md). Architecture: [`sprints/00-architecture.md`](sprints/00-architecture.md).

## Run locally

Needs Node 24+. No Docker needed: without `DATABASE_URL` the API uses embedded Postgres (PGlite) in `apps/api/.pglite`.

```sh
npm install
npm run dev        # API on :4000, web on :3000 (web proxies /api/* to the API), game server on :2567
npm test           # API tests, incl. sign-up → parent consent on embedded Postgres
npm run typecheck
```

Emails (e.g. the parent consent link) are printed in the API console in dev.

## E2E

`npm run test:e2e -w web` (Playwright) starts the API, the web app and the math grader. The grader needs `pip install -r apps/math-grader/requirements.txt`; without it the math specs skip and print the start command (`cd apps/math-grader && python3 -m uvicorn service:app --port 8099`). Screenshots go to the git-ignored `apps/web/.e2e/screenshots/`.

## Preview with mock data

`apps/web/preview` builds the real pages as a static site with a fake in-browser API (no server, no accounts). The bar at the top switches between student, parent, author and other views.

```sh
npm run preview:build -w web && npm run preview:serve -w web   # http://localhost:4173
```

It does not cover Next.js itself, cookies, Stripe or the math grader. `.github/workflows/preview.yml` tests it on every push and publishes it to GitHub Pages from `main` when the repository variable `PAGES_ENABLED` is `true` (Pages on a private repo needs a paid GitHub plan, and the site is public).

## Layout

```
apps/api        NestJS modular monolith (identity module: Better Auth + parent consent)
apps/game-server Colyseus server for the quiz battles (no database access; asks the API)
apps/web        Next.js PWA, Greek UI
packages/i18n   Greek strings (el-GR)
apps/api/drizzle  SQL migrations; after editing a schema: npm run db:generate -w api
```
