# Sprint 4 — Progress, Mastery & Adaptive Practice (MVP complete)

**Goal:** The app knows what each student is good and bad at, shows it to them (and their parents), and suggests what to practice next. **End of this sprint = MVP launch candidate.**

## Objectives

1. **Event pipeline v1**
   - Transactional outbox in Postgres. Every attempt, hint and step reveal emits a versioned event.
   - A worker relays outbox → ClickHouse in batches (ClickHouse handles many tiny inserts badly). Redpanda is added only when volume needs it (Sprint 9).
   - ClickHouse tables: `events_raw` (MergeTree, partitioned by month), materialized views for daily per-user and per-objective aggregates.
2. **Mastery model**
   - Per (student, learning objective): **Bayesian Knowledge Tracing** or an Elo-style rating. Updated asynchronously by a worker on each attempt event.
   - Exercise difficulty is calibrated from the data (Elo for items) and replaces author-guessed difficulty over time.
   - Hint and step usage lowers the credit for a correct answer.
3. **Student dashboard**
   - Per subject: mastery heatmap by chapter, weak objectives, time studied, streak.
   - "Ετοιμότητα για Πανελλαδικές" score per subject (clearly labelled as an estimate).
4. **Adaptive practice**
   - "Εξάσκηση για μένα": picks the next exercise from weak objectives whose prerequisites are mastered (uses the prerequisite graph), at about 70% predicted success.
   - Spaced repetition of past mistakes.
5. **Gamification basics** (shared with later game sprints)
   - XP, levels, daily streaks, badges (`progress` module). Weekly XP leaderboard per school year (Redis sorted sets).
6. **Parent view**
   - Linked parent account sees a weekly progress summary (in-app + email digest).
7. **Freemium gating & subscriptions**
   - Free tier: limited daily exercises and solutions. Premium subscription (Stripe Billing) unlocks everything. Any purchase by a minor (under 18) is approved and paid by the linked parent account.
   - Every payment produces a receipt transmitted to **myDATA (ΑΑΔΕ)** through a certified provider. The marketplace reuses this integration in Sprint 8.

## Deliverables
- MVP: sign-up → choose subjects → practice → see progress → subscribe.
- Closed beta with 2–3 φροντιστήρια / schools (about 200 students).

## Acceptance criteria
- After 20 attempts in a chapter the dashboard shows a mastery estimate and the "next exercise" pick is visibly targeted.
- ClickHouse lags Postgres by less than 1 minute.
- Subscription purchase, renewal and cancellation work, and receipts are transmitted to myDATA.

## Risks
- A naive mastery score that feels wrong frustrates students. Keep it explainable ("3/5 σωστές στο §2.4").
