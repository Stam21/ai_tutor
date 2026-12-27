# Sprint 9 — Big Data Analytics, Recommendations & AI Assistance

**Goal:** Turn the event stream into value: better recommendations, content-quality signals, business insight, and an AI tutor that explains **our own** solutions in Greek.

## Objectives

1. **Data platform hardening**
   - Introduce **Redpanda** (Kafka API) between the outbox and its consumers, once event volume or the number of consumers justifies it. Debezium CDC from the outbox.
   - Event schema registry with versioning and compatibility checks in CI.
   - ClickHouse: raw → cleaned → aggregate layers (materialized views). Data dictionary. Retention and TTL policies.
   - dbt (dbt-clickhouse) for modelled tables. Metabase for internal dashboards.
2. **Content analytics (item analysis)**
   - Per exercise: solve rate, median time, hint usage, discrimination (do strong students outperform weak ones on it?), and abandonment.
   - Auto-flag likely broken exercises (a correct answer rejected repeatedly, near-0% solve rate) into the CMS review queue.
3. **Recommendations**
   - "Επόμενο βήμα" across features: which exercise, battle topic, escape room or marketplace pack to try next, based on mastery gaps and the prerequisite graph.
   - Collaborative filtering for marketplace packs ("students with a similar profile found this pack useful"), computed as a nightly batch job.
   - Study plan generator: from today until the exam date, builds weekly goals from weak objectives (a free auto-roadmap).
4. **AI tutor (grounded)**
   - "Εξήγησέ μου" button on solution steps: an LLM (Claude) explains the step in simpler Greek, **given the exercise, the official solution and the student's answer as context**. It does not solve new problems from scratch, which reduces errors.
   - Feedback on wrong answers: diagnose the likely mistake (sign error, wrong formula) from the student's answer and the solution.
   - Rubric-assisted grading of free-text answers (Έκθεση, Ιστορία, Βιολογία definitions) as **guidance only**, with clear labelling.
   - Guardrails: stays on-topic, safe for minors, and every output is logged. Usage is limited per tier to control cost. Results are cached per (exercise, step).
   - Data: a data processing agreement with the LLM provider, no training on our data, and no names or other personal details in prompts (only the exercise and the student's answer).
   - Content team tool: AI drafts variants of existing exercises (different numbers) for **human review** before publishing.
5. **Business dashboards**
   - Activation funnel, D1/D7/D30 retention, subscription conversion, feature engagement, marketplace GMV, and seasonality (exam period).
6. **Privacy**
   - Pseudonymised IDs in analytics. Erasure pipeline (GDPR Art. 17) verified end to end, including deletion of the user's raw events in ClickHouse. Teacher-facing analytics show aggregates only, over at least 10 students.

## Deliverables
- Recommendation widgets live, AI explanations live (behind a flag), content-quality flags feeding the CMS, internal dashboards.

## Acceptance criteria
- Dashboard queries over 12 months of events return in under 2 s.
- A/B test framework in place. Recommendations show a measurable uplift in exercises completed.
- AI explanations are rated "βοηθητική" by more than 70% of users in sampled feedback, with zero unsafe outputs in red-team tests.

## Design decisions

- **What needs a contract is built but off.** The AI tutor starts when a provider key is set (`docs/ai-tutor.md`). It waits for a data processing agreement and a budget. Redpanda, dbt and Metabase wait for traffic that Postgres cannot handle.
- **Exercise quality comes from first tries** of at least 10 different students, straight from Postgres. Nothing is shown below that number.
- **Suggestions follow simple rules, not other students' behaviour.** They look at the subject practised last and its weakest chapter. "Students like you bought" needs many purchases first. Nothing for sale is suggested to anyone under 18.
- **The numbers page shows totals, to administrators only.** It reads Postgres directly. The A/B test needs no table: the user id decides the half (`EXPERIMENTS=on`).
- **The study plan is not stored.** It is worked out on every visit, so it always fits what the student has done. The exam date is an estimate until the student changes it, and stays in their browser.

## Task Tracker

### S09-T01 — Exercise quality for authors
Owner: backend and frontend. Depends on: none.
Status: IN REVIEW
Acceptance criteria:
- Solve rate, median time, use of help and discrimination per exercise, from first tries of at least 10 students.
- An exercise whose answer key is probably wrong is at the top of the list, with the answer most students give.
- Nobody's own words and no single student can be seen.

### S09-T02 — Study plan up to the exams
Owner: backend and frontend. Depends on: none.
Status: IN REVIEW
Acceptance criteria:
- Weekly goals from the sections a student does not know yet, spread evenly, with time left for revision.
- Another exam date gives another plan. Mastered sections disappear.
- Each section leads to its exercises, and to a battle in its chapter when there is one.

### S09-T03 — A hint for every exercise, next step on the home page
Owner: backend and frontend. Depends on: none.
Acceptance criteria:
- Every bank exercise has its own hint, which points the way and gives no answer. The gate fails without one.
- The hint button shows it after the first attempt, and the use is recorded. Authors can write one in the CMS.
- The home page shows the next exercise in the subject practised last. A new student sees no card.

### S09-T04 — AI explanations, off without a provider key
Owner: backend and frontend. Depends on: S09-T03.
Acceptance criteria:
- An opened step, a wrong answer and a written answer can be explained, from the official solution. The right answer is never given away, and nothing is marked.
- No name or id of the student is sent. Written answers with a phone number or an email are refused.
- A daily limit per student and a daily ceiling for everybody. The same question is written once.
- Students vote whether it helped, and the content team sees the result. Words of one student are shown to nobody else and are erased with the account.
- Authors get a variant of an exercise as a draft. Without a key nothing of this can be seen.

### S09-T05 — Numbers of the platform, suggestions on the home page
Owner: backend and frontend. Depends on: S09-T04.
Acceptance criteria:
- Administrators see how far new students get, who comes back after 1, 7 and 30 days, what is used, and the sales without refunds. Authors do not see the page.
- The home page suggests a battle, an escape room not yet won and, to adults only, a pack from the marketplace, all for the weakest chapter.
- With the test switched on, half of the students see no suggestions. The numbers page compares the halves and says when the difference may be chance.
