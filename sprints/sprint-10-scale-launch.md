# Sprint 10 — Scale Hardening & Launch Readiness

**Goal:** Prove the system survives exam-season peaks before the 2027 Πανελλαδικές, and get everything ready for the public launch in September 2027.

## Objectives

1. **Load testing at national scale**
   - k6 scenarios: 20k concurrent users practicing, 5k concurrent battles, 1k escape rooms, marketplace checkout spike.
   - Find and fix bottlenecks: slow queries (pg_stat_statements), missing indexes, N+1 calls, cache hit ratio (target over 90% on exercise statement reads).
2. **Scaling the infrastructure**
   - Tune ECS autoscaling for API and workers, and give game servers their own capacity.
   - PgBouncer or RDS Proxy, read replicas for read-heavy endpoints, `practice.attempt` partition maintenance (pg_partman).
   - Split the `practice` or `games` module into its own service **only if** profiling shows it is needed.
   - Multi-AZ everywhere. Define RPO/RTO (e.g. RPO 5 min, RTO 1 h) and run a disaster-recovery drill.
   - No platform migration in this sprint. The platform was chosen in Sprint 1, so the weeks before exam season carry no migration risk.
3. **Security review**
   - External penetration test. Dependency and container scanning. Fixes for all high/critical findings.
   - Review every rate limit and anti-cheat rule. Bug-bounty contact page.
4. **Operations**
   - On-call rotation, runbooks, alerting SLOs (API availability 99.9%, p95 latency under 300 ms).
   - Status page. Customer support tooling (help center in Greek, ticket system).
   - Change freeze from late May until the Πανελλαδικές end: bug fixes only.
5. **Launch preparation**
   - SEO: public exercise pages for Panellinies past papers (SSR, structured data). These drive organic traffic.
   - Partnerships with φροντιστήρια and schools (teacher-created groups). Referral program (XP or premium days).
   - Public launch in **September 2027** (start of the school year). Every year, plan capacity for **April–June** (exam season).

## Deliverables
- Production ready for national scale and exam-season traffic.
- Launch plan for September 2027.

## Acceptance criteria
- Load test at 2× expected peak passes SLOs with no errors above 0.1%.
- A disaster-recovery drill restores production from backup within the RTO.
- Pen-test has no open high/critical findings.

## Summer 2027 (between the build sprints and the launch)
- **Native apps**: Expo / React Native (iOS and Android) sharing `api-client`, `content-schema` and `i18n`. Native math keyboard, push notifications, offline download of exercise sets (answers are checked when the device is back online, since answer keys stay on the server).
- **App store rules for teens**: privacy labels and age ratings. Apple and Google take a fee on in-app purchases of digital content, which changes marketplace margins, so decide whether purchases happen in the apps or only on the web.
- Content production to fill the remaining Γ' subjects.

## After launch (backlog themes)
- Additional subjects (all orientation groups, ΕΠΑΛ specialties), Γυμνάσιο expansion.
- Live classes / tutoring sessions in the marketplace.
- School/φροντιστήριο B2B licenses with class management and teacher dashboards.
- Voice chat in escape rooms (with safety controls), tournaments and seasonal events.

## Task Tracker

### S10-T01: Public exercise pages for search engines, dependency check
- Owner: frontend
- Depends on: S03
- Acceptance: `/sitemap.xml` lists exactly the public pages, never drafts, battle questions or community pages. Exercise pages have their own description. `robots.txt` keeps search engines out until `WEB_URL` is set. CI fails on a known high or critical hole in a package used in production.

### S10-T02: Sign-in limits per visitor, security headers
- Owner: backend
- Depends on: S01
- Acceptance: behind Vercel and Render, sign-in limits count each visitor and each email separately (before: 3 sign-ins per 10 seconds for the whole site). The address is not stored. Every page sends headers against framing, type sniffing and referrer leaks. Sign-in errors are in Greek.

### S10-T03: Forgotten password, confirmed email
- Owner: backend and frontend
- Depends on: S10-T02
- Acceptance: a one-hour link by email sets a new password, works once and signs out every device. The answer is the same when no account has the address. A new account gets a link that confirms its address, and the account page can send it again. At most 5 of each an hour per address. Signing in works without confirmation; notices and digests go to confirmed addresses only.

### S10-T04: Help page, security contact, runbook, API load test
- Owner: backend, frontend and infra
- Depends on: S10-T03
- Acceptance: `/voitheia` answers the common questions and says at once if the API is down. `/.well-known/security.txt` names an address once `CONTACT_EMAIL` is set. `docs/runbook.md` says what to do for each kind of failure, after a data leak and to restore the database. A load test of the API with half a million attempts runs in CI, fails above 300 ms (95%) or 0.1% errors and lists the slowest queries.

### S10-T05: Invite a friend
- Owner: backend and frontend
- Depends on: S10-T03
- Acceptance: a student has a link to send. When the friend, in a new account, has practised on 3 different days, both get 50 XP, for at most 10 friends. Nobody sees who signed up, only how many. Deleting an account removes its invitations.

The rest of this sprint needs the real infrastructure (load at national scale, recovery drill, alerts), an outside tester, or a decision by the team.
