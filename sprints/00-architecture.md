# 00 — Architecture, Tech Stack & Data Strategy

## 1. High-level architecture

```
                         ┌──────────────── CDN (Cloudflare) ────────────────┐
                         │  static assets, images, exercise media, WAF       │
                         └───────────────┬───────────────────────────────────┘
                                         │
     ┌──────────────────┐     ┌──────────▼──────────┐      ┌────────────────────┐
     │ Web (Next.js PWA)│────▶│   API (modular       │◀────▶│ Game server         │
     │ Mobile (Expo)    │     │   monolith, NestJS)  │      │ (Colyseus, WS)      │
     └──────────────────┘     └──┬──────┬──────┬────┘      └───┬─────────────────┘
                                 │      │      │               │
                      ┌──────────▼┐ ┌───▼───┐ ┌▼───────────┐ ┌─▼──────────┐
                      │PostgreSQL │ │ Redis │ │ Meilisearch│ │ Object     │
                      │(primary + │ │cache, │ │ (Greek     │ │ storage    │
                      │ replicas) │ │queues,│ │  search)   │ │ (S3 / R2)  │
                      └─────┬─────┘ │pubsub,│ └────────────┘ └────────────┘
                            │       │leader-│
                            │ CDC   │boards │
                      ┌─────▼─────┐ └───────┘
                      │ Event bus │  (Postgres outbox → Redpanda/Kafka when volume needs it)
                      └─────┬─────┘
                ┌───────────┼──────────────┐
          ┌─────▼────┐ ┌────▼──────┐ ┌─────▼─────────┐
          │ClickHouse│ │ Workers   │ │ Math/grading  │
          │analytics │ │ (BullMQ)  │ │ service       │
          └─────┬────┘ └───────────┘ │ (Python/SymPy)│
                │                    └───────────────┘
          ┌─────▼──────────┐
          │ Metabase /     │
          │ recommendation │
          │ jobs           │
          └────────────────┘
```

### Modules inside the API monolith

| Module | Owns |
|--------|------|
| `identity` | users, roles (student / parent / teacher / admin), auth, parental consent |
| `curriculum` | subjects, chapters, topics, learning objectives |
| `content` | exercises, solutions, media, versions, authoring workflow |
| `practice` | sessions, attempts, grading, bookmarks (the Λυσάρι) |
| `progress` | mastery per topic, streaks, XP, badges |
| `games` | battle/escape-room metadata, results, Elo, leaderboards (live play happens on the game server) |
| `community` | profiles, friends, groups, threads, reports, moderation |
| `marketplace` | products, purchases, entitlements, payouts, invoices |
| `notifications` | email, push, in-app |

Rules: modules talk only through their public service interfaces or domain events. They never read another module's tables. Each module gets its own Postgres schema (`content.*`, `practice.*`, ...), so any module can later move to its own service and database.

## 2. Tech stack and the reasons for each choice

| Concern | Choice | Why |
|---------|--------|-----|
| Language | **TypeScript** end to end | One language for web, mobile, API and game server, plus shared types and validation (Zod) |
| Web | **Next.js** (App Router) + Tailwind | SSR for SEO on public pages (marketplace, free exercises), PWA for students |
| Mobile | **Expo / React Native** (summer 2027, after the build sprints) | Reuses the TS logic and API client |
| API | **NestJS** on Node | Module system fits the modular-monolith rules |
| ORM / migrations | **Drizzle** or Prisma | Typed SQL with versioned migrations |
| Primary DB | **PostgreSQL 17+** (AWS RDS or Aurora) | Relational integrity for users, payments and curriculum. JSONB for exercise bodies. Read replicas and partitioning cover scale. |
| Cache / realtime glue | **Redis** (Valkey), **two instances** | `cache` (eviction on, `allkeys-lru`) for cached reads. `state` (`noeviction`, persistence on) for sessions, rate limits, BullMQ queues, matchmaking, sorted-set leaderboards, Colyseus presence, pub/sub. With one shared instance, cache pressure would evict jobs and sessions. |
| Real-time games | **Colyseus** (Node), horizontally scaled with Redis presence | Authoritative room state, built-in matchmaking and reconnection, suited to quizzes and escape rooms |
| Search | **Meilisearch** (OpenSearch later if needed) | Accent- and case-insensitive Greek search (`άσκηση` = `ασκηση` = `ΑΣΚΗΣΗ`) works out of the box |
| Object storage | **S3 / Cloudflare R2** + CDN | Exercise images, PDFs, teacher uploads, avatars. R2 has no egress fees. |
| Math rendering | **KaTeX** + **MathLive** (math input keyboard) | Fast LaTeX rendering. MathLive lets students type formulas on phones. |
| Math grading | **Python FastAPI + SymPy** micro-service | Checks symbolic equivalence (`2(x+1)` ≡ `2x+2`). This is the only Python service. |
| Event streaming | Postgres **transactional outbox** → **Redpanda** (Kafka API) once >~1k events/s | No Kafka ops burden until volume justifies it |
| Analytics DB | **ClickHouse** (ClickHouse Cloud) | Billions of attempt events, sub-second aggregations, cheap storage |
| BI | **Metabase** | Internal dashboards for content and product teams |
| Payments | **Stripe Connect** (Express accounts) | Marketplace split payments and teacher payouts. Supports Greece. |
| Greek invoicing | **myDATA (ΑΑΔΕ)** via a certified e-invoicing provider | Legally required transmission of receipts and invoices |
| Auth | **Better Auth** (TypeScript library) inside `identity`: sessions + Google/Apple OAuth. **Keycloak** only if schools later need SSO | Full control over minors and consent flows, no per-user fees |
| AI (Sprint 9) | LLM API (Claude) for hints and explanations, grounded on our own solutions | Explains solutions without inventing content |
| Infra | **AWS, one region (eu-central-1)**: ECS Fargate for web, API, workers and grader. RDS, ElastiCache, Terraform, GitHub Actions | App and database in the same cloud and region (an app on a PaaS talking to a database in another cloud adds latency to every query). Fargate autoscales with no cluster to run. Move to EKS only if the number of services grows a lot. |
| Observability | OpenTelemetry → Grafana (Loki, Tempo, Prometheus), Sentry | Traces across API, game server and workers |
| Region | EU (Frankfurt) | GDPR data residency and low latency to Greece |

## 3. How knowledge is stored (the core of the product)

### 3.1 Curriculum taxonomy (relational, Postgres `curriculum` schema)

```
School type (ΓΕΛ; ΕΠΑΛ later)
 └─ Class (Α', Β', Γ' Λυκείου)
     └─ Subject (Νεοελληνική Γλώσσα και Λογοτεχνία, Μαθηματικά, Φυσική, Χημεία, Βιολογία, Αρχαία Ελληνικά, Ιστορία, Λατινικά, Οικονομία (ΑΟΘ), Πληροφορική…)
         └─ Book (official ΙΤΥΕ "Διόφαντος" textbook + edition)
             └─ Chapter → Section (§) → Topic
                  └─ Learning objective (atomic skill, e.g. "Υπολογισμός ορίου με κανόνα De L'Hospital")
```

- **Orientation groups are not a level of the tree.** One subject belongs to several groups (Φυσική Γ' is in Θετικές and Υγείας, ΝΓ&Λ is in all four), so groups link to subjects many-to-many, per class (`group_subject` table). Α' Λυκείου has no groups, Β' has two (Ανθρωπιστικές, Θετικές), Γ' has four (Ανθρωπιστικές, Θετικές, Υγείας, Οικονομίας & Πληροφορικής).
- A **topic graph** (prerequisite edges between learning objectives) is stored as an adjacency table. Recursive CTEs serve it, so no graph DB is needed. Adaptive practice and roadmaps rely on it.
- Each exam-year syllabus (εξεταστέα ύλη changes yearly) is a **syllabus version** that marks which objectives are in scope.

### 3.2 Exercises (Postgres `content` schema: relational metadata + JSONB body)

```sql
exercise(id, slug, subject_id, difficulty 1-5, source, author_id, license,
         status draft|review|published|archived, current_version_id, created_at)
exercise_version(id, exercise_id, version, body JSONB, solution JSONB,
                 answer_spec JSONB, created_by, created_at)
exercise_objective(exercise_id, objective_id, weight)
exercise_tag(exercise_id, tag)          -- "Θέμα Β", "Πανελλαδικές 2023", "τράπεζα θεμάτων"
media(id, s3_key, mime, width, height, alt_text_el)
```

`body`/`solution` are **block documents** (similar to Notion/ProseMirror JSON):

```json
{ "blocks": [
  { "type": "text",  "md": "Δίνεται η συνάρτηση $f(x)=x^2-4x+3$." },
  { "type": "image", "media_id": "…", "alt": "Γραφική παράσταση" },
  { "type": "part",  "label": "α)", "prompt": "Να βρείτε τις ρίζες της f.",
    "answer_ref": "a1" }
]}
```

`answer_spec` defines how each part is graded:

| type | Grading |
|------|---------|
| `mcq` / `multi_select` / `true_false` (Σωστό-Λάθος, very common in Panellinies) | exact match |
| `numeric` | value ± tolerance, units |
| `expression` | symbolic equivalence via the SymPy service |
| `fill_blank`, `ordering`, `matching` (αντιστοίχιση) | exact or set match |
| `free_text` / proofs | self-assessment against the official solution, teacher grading, or AI-assisted rubric grading (Sprint 9) |

Solutions are **step lists**. Each step can be revealed one at a time ("Δείξε μου το επόμενο βήμα"), which is the core of the Λυσάρι experience.

Why not a document DB: exercises are tied to curriculum, authors, purchases and attempts, so integrity matters. JSONB gives schema flexibility where it is needed, and the body is validated by a shared Zod schema on write.

### 3.3 Content sources

1. Past Panhellenic exam papers (published by the Ministry) and the **Τράπεζα Θεμάτων Διαβαθμισμένης Δυσκολίας** of ΙΕΠ, which is used for in-school exams. Πανελλαδικές cover Γ' only, so the Τράπεζα is the main free source for Α' and Β'. Confirm reuse terms and always attribute the source.
2. In-house authors (paid content team). Most of the volume comes from here.
3. Marketplace teachers (Sprint 8). Their content stays isolated and only buyers get access.
4. Import pipeline for Word/LaTeX documents → block JSON with human review. Most Greek teachers write in Word with MathType, and pandoc cannot read MathType objects, so authors first convert them to LaTeX with MathType's "Convert Equations" command. PDFs and scans go through math OCR (e.g. Mathpix).

### 3.4 Student activity data

| Data | Store | Retention |
|------|-------|-----------|
| Current state (mastery per objective, streaks, purchases) | Postgres | life of account |
| Every attempt, step reveal, hint, battle answer (event stream) | Postgres `practice.attempt` (partitioned by month) **and** ClickHouse | hot 12 months in PG, all history in ClickHouse |
| Realtime game state | Colyseus memory + Redis | ephemeral; final results written to Postgres |
| Leaderboards | Redis sorted sets, snapshotted to Postgres nightly | — |

## 4. Scaling strategy (from launch to national scale)

Target sizing: Greece has about 100k Γ' Λυκείου candidates per year and about 300k Lyceum students. Design for **300k registered users, 50k daily actives, and peaks of 20k concurrent** in the May–June exam season and the evening study hours from 18:00 to 23:00.

| Stage | Users | Setup |
|-------|-------|-------|
| Launch | <10k | 2 API tasks, 1 game server, Postgres primary + replica, 2 managed Redis instances (`cache`, `state`) |
| Growth | 10k–100k | API autoscaling, PgBouncer or RDS Proxy, 2+ read replicas, CDN caching of free exercise statements, ClickHouse for all analytics |
| National | 100k–300k+ | Partitioned attempt tables, Redpanda for events, game server sharded by region/room via Colyseus presence, split `practice` and `games` into their own services if needed |

Key techniques:
- **Published exercises are immutable per version**, so their statements cache aggressively at the CDN and in Redis, and most read traffic never touches Postgres. Answer keys, solutions and paid content never go into the public CDN cache: the API serves them after an access check (free-tier limits, premium, marketplace purchases) and caches them server-side.
- **Writes are mostly appends** (attempts). They go through the API to a partitioned table and the outbox. Mastery is recomputed asynchronously by workers.
- **Stateless API**: sessions live in Redis `state`, so API instances can be scaled freely.
- **Game server is stateful per room.** Colyseus routes players to the process that owns the room, and Redis tracks presence and matchmaking.
- **Rate limiting** in Redis per user and IP, to block answer brute-forcing and spam.
- **Backpressure**: heavy jobs (PDF import, recommendation builds, email blasts) run on BullMQ workers, never in request handlers.

## 5. Big data and analytics

```
API / game server ──▶ outbox table ──▶ (Debezium or worker) ──▶ Redpanda ──▶ ClickHouse
                                                                   └──▶ workers (mastery, notifications)
```

- **Event schema** (versioned, JSON): `exercise_attempted`, `step_revealed`, `hint_used`, `battle_answered`, `room_puzzle_solved`, `purchase_completed`, ... Each event carries `user_id` (pseudonymous), `objective_ids`, `duration_ms`, `correct`, `client`.
- **Uses:**
  - Students: weak-topic detection, predicted exam readiness per subject.
  - Teachers (marketplace): how their content performs.
  - Content team: item analysis (difficulty and discrimination per exercise, bad-exercise detection).
  - Business: retention, conversion and funnels.
- **Models:** start with Bayesian Knowledge Tracing / Elo-style item difficulty (simple, explainable, cheap). Move to deep knowledge tracing only if data shows a gain.
- **Privacy:** analytics hold pseudonymous IDs only, and the ID ↔ person mapping stays in Postgres. Pseudonymous data is still personal data under GDPR, so an erasure request also deletes that user's raw events in ClickHouse (batched lightweight `DELETE`). Only aggregates that cannot identify anyone are kept.

## 6. Security, privacy and compliance

- Almost every user is 15–18, so a minor. GDPR plus Ν. 4624/2019: users **under 15 need parental consent** (verified by email to a parent), which mostly affects Α' Λυκείου students in the autumn. Parent accounts can see progress, and **every purchase by a minor (under 18) is approved and paid by a parent**.
- Data minimization for minors: no public real names by default, no location, no open DMs with adults (see Sprint 7).
- Payments only through Stripe (PCI handled by Stripe).
- Teacher verification (identity + ΑΦΜ for payouts/invoicing).
- OWASP baseline, CSP, encryption at rest (managed DB/S3), TLS everywhere, secrets in AWS Secrets Manager, audit log for admin actions.
- Backups: Postgres PITR (7–30 days), daily snapshots to a separate account, quarterly restore drills.

## 7. Repository layout (monorepo, pnpm + Turborepo)

```
apps/
  web/            Next.js
  mobile/         Expo (summer 2027)
  api/            NestJS modular monolith
  game-server/    Colyseus
  math-grader/    FastAPI + SymPy
  workers/        BullMQ consumers (can live inside api at first)
packages/
  content-schema/ Zod schemas for exercise blocks + answer specs (shared by everything)
  ui/             design system (Greek typography, KaTeX components)
  api-client/     generated from OpenAPI
  i18n/           Greek strings
infra/            Terraform, k8s manifests / Helm
sprints/          this plan
```
