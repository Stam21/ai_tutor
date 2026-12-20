# Smoke suite

End-to-end checks of the implemented features against the real API and a real (embedded PGlite) database. No request mocking is allowed in this directory.

## Run

```
npm run test:e2e -w web -- smoke     # only this suite
npm run test:e2e -w web              # all suites (main, retry, smoke)
```

`scripts/e2e.mjs` runs the main, retry and smoke Playwright configs in turn; the `smoke` arg runs only the smoke config (Playwright starts a config's servers even when its filter matches nothing).

## What `playwright.smoke.config.ts` starts

- API: `npm run build -w api`, then `node apps/api/dist/main.js` with cwd `apps/web/.e2e/smoke-db`, wiped on every run. `DATABASE_URL` is unset, so PGlite creates `./.pglite` there: always a fresh DB, and the shared `apps/api/.pglite` is never touched.
- Web: `next build` then `next start`, proxying `/api/*` to the API.

## Environment

| Variable             | Default                   | Meaning                                                                                                                                              |
| -------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `E2E_SMOKE_WEB_PORT` | `3300`                    | web port (must be free; servers are not reused)                                                                                                      |
| `E2E_SMOKE_API_PORT` | `4300`                    | API port (must be free)                                                                                                                              |
| `DATABASE_URL`       | unset                     | the config unsets it for the API; set means a different DB                                                                                           |
| `NODE_ENV`           | `development` for the API | must NOT be `production`: the seeded `test@example.com` / `test` student, the `dev-author` and `POST /api/dev/sign-in` exist only outside production |

Seeded data used: student `test@example.com` / `test`, author via `POST /api/dev/sign-in`, published exercise id 1 (`Παράγωγος`, math, answer `a` = mcq with correct option 0).

## Manual start (to debug)

```
npm run build -w api
mkdir -p /tmp/smoke-db && cd /tmp/smoke-db && PORT=4300 WEB_URL=http://localhost:3300 node <repo>/apps/api/dist/main.js
cd apps/web && API_URL=http://localhost:4300 npm run build && API_URL=http://localhost:4300 npm run start -- -p 3300
```
