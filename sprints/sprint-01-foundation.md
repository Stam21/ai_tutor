# Sprint 1 — Foundation

**Goal:** A deployed, empty-but-real app. A Greek-speaking user can sign up, log in and see a dashboard shell. Every later sprint builds on this without rework.

## Objectives

1. **Monorepo and tooling**
   - pnpm + Turborepo with `apps/web`, `apps/api` and `packages/{ui,i18n,content-schema,api-client}`.
   - ESLint, Prettier, TypeScript strict, Vitest, Playwright.
2. **Infrastructure (EU region)**
   - Terraform, all in AWS eu-central-1: RDS Postgres (with PITR), two ElastiCache Redis instances (`cache`, `state`), ECS Fargate services. Media in an S3/R2 bucket behind the CDN.
   - Environments: `dev`, `staging`, `prod`. Secrets in a secret manager.
   - GitHub Actions: lint → test → build → deploy to staging on merge, then promote to prod manually.
3. **Identity module**
   - Better Auth: email + password (argon2), Google and Apple OAuth, sessions in Redis `state` (httpOnly cookies).
   - Roles: `student`, `parent`, `teacher`, `admin`.
   - Sign-up asks for date of birth. **Under 15 → parent consent flow** (parent email, confirmation link, account limited until confirmed). Any student can link a parent account, and from Sprint 4 every purchase by a minor goes through it.
   - Student profile: school type (ΓΕΛ/ΕΠΑΛ), class (Α'/Β'/Γ'), orientation group (Β' and Γ' only), selected exam subjects.
4. **Greek localization**
   - All UI from `packages/i18n` (`el-GR`), Greek date/number formatting.
   - Fonts with full Greek + polytonic support (polytonic is needed for Αρχαία), e.g. Noto Sans / GFS Didot for classical texts.
   - Greek-aware slug and search normalization utility (strip τόνοι and lowercase, final σ/ς).
5. **App shell**
   - Next.js layout, navigation (Λυσάρι, Μονομαχίες, Escape Room, Κοινότητα, Αγορά, Προφίλ), shown as "soon" placeholders.
   - PWA manifest, responsive and mobile-first design.
6. **Observability baseline**
   - Sentry, OpenTelemetry traces, structured logs, uptime check, `/health` endpoints.
7. **Legal pages**: Όροι Χρήσης, Πολιτική Απορρήτου, cookie consent (GDPR).
8. **Content production starts now**: authors write in a Word/LaTeX template (equations as LaTeX or Word equations, not MathType objects) that the Sprint 2 importer ingests. The exercise bank does not wait for the CMS.

## Deliverables
- Live staging URL with sign-up/login/consent working end to end.
- ADRs (architecture decision records) for: modular monolith, Postgres + JSONB, Colyseus, ClickHouse.

## Acceptance criteria
- A 14-year-old cannot use social or purchase features until a parent confirms.
- A deploy to staging happens automatically on merge, and rollback takes one command.
- Lighthouse mobile score ≥ 90 on the shell.

## Risks
- Under-15 consent UX adds friction. Measure the drop-off from day 1.

## Task Tracker

### S01-T01 — Monorepo, TypeScript strict, Vitest, CI checks
- Owner: backend
- Status: DONE
- Depends on: —
- Description: Objective 1 + CI part of 2. npm workspaces + Turborepo (pnpm unavailable on dev machine), `apps/api`, `apps/web`, `packages/i18n`, GitHub Actions typecheck/test/build.
- Acceptance Criteria:
  - [x] `npm run typecheck`, `npm test`, `npm run build` pass from the root
  - [x] CI workflow runs the same three commands

### S01-T02 — ESLint + Prettier across workspaces
- Owner: backend
- Status: TODO
- Depends on: S01-T01
- Description: Objective 1. One shared config at the root, `npm run lint` via Turborepo, added to CI.
- Acceptance Criteria:
  - [ ] `npm run lint` passes on the current code and is a CI step
  - [ ] `npm run format:check` (Prettier) passes and is a CI step

### S01-T03 — Infrastructure as code (AWS eu-central-1)
- Owner: backend
- Status: BLOCKED
- Depends on: —
- Description: Objective 2. Terraform under `infra/`: RDS Postgres with PITR, two ElastiCache instances (`cache` allkeys-lru, `state` noeviction), ECS Fargate services for api/web, S3/R2 + CDN, secrets manager; envs dev/staging/prod. BLOCKED: needs an AWS account and the user's go-ahead on costs.
- Acceptance Criteria:
  - [ ] `terraform validate` and `terraform plan` succeed for staging
  - [ ] No secrets in the repo

### S01-T04 — Deploy pipeline (staging on merge, manual prod promote)
- Owner: backend
- Status: TODO
- Depends on: S01-T03
- Description: Objective 2. Build container images, deploy to staging on merge to main, manual promotion to prod, one-command rollback.
- Acceptance Criteria:
  - [ ] Merge to main deploys staging automatically
  - [ ] Rollback is one documented command

### S01-T05 — Email/password auth, roles, student profile
- Owner: backend
- Status: DONE
- Depends on: S01-T01
- Description: Objective 3. Better Auth in `identity` module, roles, profile (school type, class, orientation group) validated server-side.
- Acceptance Criteria:
  - [x] Sign-up rejects invalid class/group combinations with a Greek message
  - [x] Clients cannot set `role` or `consentStatus`

### S01-T06 — Parent consent flow for under-15s
- Owner: backend
- Status: DONE
- Depends on: S01-T05
- Description: Objective 3. Pending status, 7-day single-use hashed token, POST confirm endpoint.
- Acceptance Criteria:
  - [x] Under-15 sign-up needs a parent email different from the student's
  - [x] Token works once, then is rejected; status becomes `granted`

### S01-T07 — Sessions in Redis `state`
- Owner: backend
- Status: TODO
- Depends on: S01-T03
- Description: Objective 3. Better Auth `secondaryStorage` on Redis when `REDIS_URL` is set; remove the `shortcut:` comment in `apps/api/src/identity/auth.ts`.
- Acceptance Criteria:
  - [ ] With `REDIS_URL` set, sessions are read from Redis (test or documented manual check)
  - [ ] Without it, local dev still works

### S01-T08 — Real email provider (Amazon SES)
- Owner: backend
- Status: TODO
- Depends on: S01-T03
- Description: Objective 3. Replace `consoleEmail` in production with SES; console stays for dev.
- Acceptance Criteria:
  - [ ] Production sends the consent email through SES
  - [ ] A failed send is logged and the student can request a resend

### S01-T09 — Google and Apple OAuth (backend)
- Owner: backend
- Status: TODO
- Depends on: S01-T05
- Description: Objective 3. Enable providers when their env vars are set. OAuth users have no birth date, so they get `consentStatus: needs_profile` and an endpoint to complete the profile (same validation as sign-up, incl. consent flow).
- Acceptance Criteria:
  - [ ] Profile-completion endpoint reuses `validateProfile` and starts the consent flow for under-15s
  - [ ] Tests cover completing a profile for a 14- and a 16-year-old

### S01-T10 — Profile completion page for OAuth users
- Owner: frontend
- Status: TODO
- Depends on: S01-T09
- Description: Objective 3. "Συνέχεια με Google/Apple" buttons, and a page that collects birth date, school type, class, group (and parent email if under 15) for `needs_profile` users before the dashboard.
- Acceptance Criteria:
  - [ ] A `needs_profile` user is always redirected to the page until done
  - [ ] All strings in `packages/i18n`

### S01-T11 — Greek i18n, app shell, PWA
- Owner: frontend
- Status: DONE
- Depends on: S01-T01
- Description: Objectives 4–5. `packages/i18n`, Noto Sans with polytonic subset, sign-up/sign-in/dashboard/parent-consent pages, manifest, dark mode.
- Acceptance Criteria:
  - [x] `<html lang="el">`, all UI text from `packages/i18n`
  - [x] Dashboard shows the five features as "Σύντομα" and the pending-consent notice

### S01-T12 — Greek search/slug normalization utility
- Owner: backend
- Status: TODO
- Depends on: S01-T01
- Description: Objective 4. Pure function: lowercase, strip τόνοι/διαλυτικά, final ς→σ; Greek-aware slugs. Lives where Sprint 2 search will use it. Carried over into S02-T09.
- Acceptance Criteria:
  - [ ] `ΆΣΚΗΣΗ`, `άσκηση`, `ασκηση` normalize to the same string (test)
  - [ ] `slugify('Παράγωγος συνάρτησης')` gives a stable ASCII-or-Greek slug (test)

### S01-T13 — Observability baseline
- Owner: backend
- Status: TODO
- Depends on: S01-T01
- Description: Objective 6. Structured JSON logs, OpenTelemetry traces, Sentry in api and web (DSN from env, disabled when unset). `/api/health` already exists.
- Acceptance Criteria:
  - [ ] Logs are JSON in production
  - [ ] With no DSN set, nothing breaks locally

### S01-T14 — Legal pages and cookie consent
- Owner: frontend
- Status: TODO
- Depends on: S01-T11
- Description: Objective 7. Όροι Χρήσης, Πολιτική Απορρήτου pages (placeholder text clearly marked until a lawyer supplies it), cookie notice, links in footer and sign-up form.
- Acceptance Criteria:
  - [ ] Pages reachable from every page footer and from sign-up
  - [ ] Placeholder text is visibly marked as draft

### S01-T15 — E2E tests and Lighthouse check
- Owner: frontend
- Status: TODO
- Depends on: S01-T11
- Description: Acceptance criteria of this sprint. Playwright: sign-up (16-year-old → dashboard; 14-year-old → pending notice → parent link → granted).
- Acceptance Criteria:
  - [ ] `npm run test:e2e -w web` passes locally against embedded Postgres
  - [ ] Lighthouse mobile score ≥ 90 on `/` (report the number)

### S01-T16 — Architecture decision records
- Owner: backend
- Status: TODO
- Depends on: —
- Description: Deliverables. `docs/adr/` for modular monolith, Postgres + JSONB, Colyseus, ClickHouse, PGlite for local dev, Better Auth.
- Acceptance Criteria:
  - [ ] One short ADR per decision (context, decision, consequences)
