# Sprint 3 — Exercise Arena ("Λυσάρι")

**Goal:** A student picks a subject and chapter, practices at their own pace, answers interactively, gets instant feedback and can reveal the solution step by step.

## Objectives

1. **Browse & choose**
   - Subject → chapter → section tree that follows the official book order (students know their book).
   - Filters: difficulty, source (Πανελλαδικές / Τράπεζα Θεμάτων / original), "unsolved only", "only what's in this year's syllabus".
   - Ready-made sets: "Θέματα Πανελλαδικών ανά κεφάλαιο", "Επανάληψη κεφαλαίου".
2. **Exercise player** (the heart of the app)
   - Renders block documents (KaTeX, images, graphs).
   - Answer inputs per type: choices, Σωστό/Λάθος, numeric, **math expression via the MathLive keyboard** (mobile friendly), matching via drag and drop, fill-in-the-blank, free text.
   - "Έλεγχος" gives instant correctness per sub-question.
   - **Step-by-step solution reveal**: "Υπόδειξη" (hint), then "Επόμενο βήμα", then "Πλήρης λύση". Every reveal is recorded.
   - Free-text and proof answers (and most of ΝΓ&Λ): show the model answer with its marking criteria (κριτήρια βαθμολόγησης) as a checklist, and let the student self-assess (Σωστό / Μερικώς / Λάθος).
3. **Grading service**
   - Grading runs in the `practice` module of the API (answers are never sent to the client before submission).
   - `apps/math-grader` (FastAPI + SymPy): `POST /equivalent {expected, given, variables}` → true/false, with a timeout and sandboxing. Results are cached by (expected, given) hash.
   - **Never pass student input to `sympify` or `parse_expr`.** They call Python `eval`, so a crafted answer could run code on the server. Parse the LaTeX/MathJSON that MathLive produces with a parser that does not use eval. Run each check in a worker process with CPU-time and memory limits, because simplifying some expressions never finishes.
   - Numeric tolerance and unit handling.
4. **Practice sessions & attempts**
   - `practice.session`, `practice.attempt` (partitioned by month): answer, correctness, time spent, hints and steps used.
   - Bookmarks ("Αποθηκευμένες"), personal notes per exercise, "Λάθη μου" (list of exercises answered wrong for review).
5. **Accessibility & UX**
   - Keyboard navigation, screen-reader text for math (KaTeX MathML output), dark mode, works on a 360px-wide phone.
   - Offline-tolerant: the current exercise stays usable if the connection drops, and the answer submits on reconnect.

## Deliverables
- A full practice loop live on staging for the seed subjects.
- E2E tests for each answer type.

## Acceptance criteria
- `2(x+1)` is accepted when the expected answer is `2x+2`. `2x+1` is rejected.
- Correct answers cannot be read from network responses before submission.
- p95 time from tapping "Έλεγχος" to feedback is under 300 ms (SymPy grading under 800 ms).

## Risks
- Math input on phones is hard. Run user tests with real students this sprint.

## Task Tracker

### S03-T01 — Regression tests: answer keys never leave the public API
- Owner: backend
- Status: TODO
- Depends on: —
- Description: Objective 3 (acceptance criterion 2). `apps/api/src/content/public.ts` already selects only the statement. Add regression tests so this cannot silently break: public list and detail responses contain no `solution` or `answerSpec` keys and no seeded answer string, and unpublished exercises return 404 on public routes.
- Acceptance Criteria:
  - [ ] Test seeds an exercise with a known answer string and asserts the public list and detail JSON contain neither that string nor the `solution`/`answerSpec` keys
  - [ ] An unpublished exercise returns 404 on `GET /exercises/:id`

### S03-T02 — Subject tree in official book order
- Owner: backend
- Status: TODO
- Depends on: S02-T02
- Description: Objective 1. `GET /subjects/:id/tree` returns subject → book → chapter → section sorted by the stored book order field, not alphabetically. Unknown subject id returns 404. Tree data comes from the curriculum module.
- Acceptance Criteria:
  - [ ] A fixture inserted out of order returns chapters and sections in book order (test)
  - [ ] Unknown subject id returns 404 (test)

### S03-T03 — Browse tree page (subject → chapter → section)
- Owner: frontend
- Status: TODO
- Depends on: S03-T02
- Description: Objective 1. Expandable subject → chapter → section tree page in `apps/web`, Greek labels from `packages/i18n`, renders sections in the order the API returns them.
- Acceptance Criteria:
  - [ ] Keyboard only (Tab, Enter) opens a section and lists its exercises (Playwright)
  - [ ] At 360px wide the tree has no horizontal scroll (Playwright)
  - [ ] Section order on the page matches the API response order (test using the S03-T02 fixture)

### S03-T04 — Browse filter API and ready-made sets
- Owner: backend
- Status: TODO
- Depends on: —
- Description: Objective 1. Extend public `GET /exercises` with a `set` parameter: `past_papers_by_chapter` (Θέματα Πανελλαδικών ανά κεφάλαιο) and `chapter_review` (Επανάληψη κεφαλαίου). Existing filters are subject, chapter, difficulty, source, tag. Validate `source` against an allow-list (Πανελλαδικές, Τράπεζα Θεμάτων, original) with zod.
- Acceptance Criteria:
  - [ ] `difficulty=6` and `source=unknown` each return 400 (test)
  - [ ] `set=past_papers_by_chapter&chapter=<id>` returns only Πανελλαδικές exercises in that chapter (test)
  - [ ] `set=chapter_review&chapter=<id>` returns only exercises in that chapter (test)

### S03-T05 — "Unsolved only" and "this year's syllabus" filters
- Owner: backend
- Status: TODO
- Depends on: S03-T04, S03-T08, S02-T02
- Description: Objective 1. `unsolved=true` excludes exercises the current user has answered correctly (reads `practice.attempt`). `inSyllabus=true` keeps exercises linked to objectives in the current exam year's `syllabus_version`. Anonymous `unsolved=true` returns 401.
- Acceptance Criteria:
  - [ ] An exercise with a correct attempt by the user is excluded by `unsolved=true` and included without it (test)
  - [ ] Anonymous `unsolved=true` returns 401 (test)
  - [ ] An exercise linked only to objectives outside the current syllabus is excluded by `inSyllabus=true` (test)

### S03-T06 — Filter panel and ready-made set chooser
- Owner: frontend
- Status: TODO
- Depends on: S03-T03, S03-T04, S03-T05
- Description: Objective 1. Filter panel (difficulty, source, unsolved only, this year's syllabus) and the set chooser on the browse page. Filter state lives in the URL so a filtered view can be shared and reloaded.
- Acceptance Criteria:
  - [ ] Each filter updates the URL and the result list (Playwright)
  - [ ] Reloading a filtered URL restores the same filters and results (Playwright)
  - [ ] For anonymous users the "unsolved only" control is disabled with a Greek hint (Playwright)

### S03-T07 — Answer-type contracts (zod)
- Owner: backend
- Status: TODO
- Depends on: S03-T01
- Description: Objective 2. In `packages/content-schema`, define zod schemas for each answer type: choices, true_false (Σωστό/Λάθος), numeric, math (MathLive LaTeX/MathJSON), matching, fill_blank, free_text (with self-assessment Σωστό / Μερικώς / Λάθος). Used by the check and attempt endpoints to reject malformed input at the trust boundary.
- Acceptance Criteria:
  - [ ] Every answer type has a schema with one valid and one invalid payload test
  - [ ] A payload with an unknown answer type returns 400 (test)

### S03-T08 — Practice session and attempt storage with idempotency
- Owner: backend
- Status: TODO
- Depends on: S03-T07
- Description: Objective 4. New `practice` module: `practice.session` and `practice.attempt` tables (attempt partitioned by month), migration generated with `npm run db:generate -w api`. Attempt fields: answer, correct, time spent, hints used, steps revealed, self-assessment (free text). `POST /practice/attempts` requires a client-generated idempotency key so a retry after reconnect does not create a second attempt. If monthly partitioning does not work on embedded PGlite, use a plain table with a `// shortcut:` comment.
- Acceptance Criteria:
  - [ ] Migration applies on a fresh embedded PGlite database (test)
  - [ ] Posting the same idempotency key twice stores one attempt and returns the same id (test)
  - [ ] An attempt whose answer fails its type schema returns 400 and stores nothing (test)

### S03-T09 — Grader core: safe parsing, equivalence, tolerance, units
- Owner: backend
- Status: TODO
- Depends on: —
- Description: Objective 3. In `apps/math-grader` (FastAPI + SymPy), parse MathLive LaTeX/MathJSON with a parser that never calls `sympify`, `parse_expr`, `eval` or `exec`. Implement the equivalence check, numeric tolerance and unit handling as pure functions with unit tests.
- Acceptance Criteria:
  - [ ] `2(x+1)` is equivalent to expected `2x+2`, and `2x+1` is not (test)
  - [ ] Numeric answers inside the configured tolerance pass and outside it fail (test)
  - [ ] No call to `sympify`, `parse_expr`, `eval` or `exec` exists in `apps/math-grader` (grep check in the test suite)

### S03-T10 — Grader service: sandbox, timeout, cache, endpoint
- Owner: backend
- Status: TODO
- Depends on: S03-T09
- Description: Objective 3. `POST /equivalent {expected, given, variables}` returns `{equivalent: boolean}` or a distinct `timeout` status. Each check runs in a worker process with CPU-time and memory limits and a wall-clock timeout. Results are cached by a hash of (expected, given). A timeout is never reported as a wrong answer.
- Acceptance Criteria:
  - [ ] An expression that makes SymPy run past the limit returns `timeout` in time and the service still answers the next request (test)
  - [ ] A repeated identical request is served from cache (test)
  - [ ] p95 under 800 ms for a fixture set of 50 typical uncached checks (benchmark script)

### S03-T11 — Practice check endpoint (Έλεγχος)
- Owner: backend
- Status: TODO
- Depends on: S03-T07, S03-T10
- Description: Objectives 2 and 3. `POST /practice/check` takes an exercise id and per-sub-question answers, validates them, reads the answer spec server-side, calls the grader for math answers, and returns per-sub-question correctness only. The expected answer is never returned. A grader timeout or error returns a retryable 503.
- Acceptance Criteria:
  - [ ] Correct and incorrect responses contain no expected answer string (test)
  - [ ] With the grader stubbed to hang, the endpoint returns the retryable 503 within 1 s (test)
  - [ ] p95 under 300 ms with the grader cache warm, measured over 100 requests (load script)

### S03-T12 — Hint and step reveal API
- Owner: backend
- Status: TODO
- Depends on: S03-T01, S03-T08
- Description: Objective 2. `POST /practice/reveal` with `level: hint | next_step | full`. Steps come from the server-side solution in order, one per request. Each reveal is recorded on the attempt. The full solution is returned only for `level: full`.
- Acceptance Criteria:
  - [ ] Successive `next_step` requests return steps 1, 2, 3 in order and no request can skip ahead (test)
  - [ ] Each reveal writes one reveal row linked to the attempt (test)
  - [ ] The full solution is absent from exercise GET and check responses (test)

### S03-T13 — Bookmarks, notes and "Λάθη μου" API
- Owner: backend
- Status: TODO
- Depends on: S03-T08
- Description: Objective 4. Bookmark add, remove and list; a personal note per exercise (get and put, length validated with zod); "Λάθη μου" list = exercises whose latest attempt by the user is wrong. Notes are readable only by their owner.
- Acceptance Criteria:
  - [ ] User B cannot read or change user A's note (test)
  - [ ] An exercise drops out of "Λάθη μου" after a later correct attempt (test)
  - [ ] A note over the length limit returns 400 (test)

### S03-T14 — Block renderer completion (KaTeX, images, graphs)
- Owner: frontend
- Status: TODO
- Depends on: S03-T01
- Description: Objective 2. Complete `apps/web/app/exercise-renderer.tsx` for every block type in the content schema: KaTeX with MathML output for screen readers, images, and graphs. A formula that fails to render shows its source text instead of crashing the page.
- Acceptance Criteria:
  - [ ] A fixture with one block of each type renders without errors (test)
  - [ ] Invalid LaTeX shows the raw source and the rest of the page still renders (test)
  - [ ] Rendered formulas contain MathML output (test)

### S03-T15 — Player shell and instant feedback (Έλεγχος)
- Owner: frontend
- Status: TODO
- Depends on: S03-T11, S03-T14
- Description: Objective 2. Exercise page in `apps/web`: statement, one answer area per sub-question, "Έλεγχος" button calling `POST /practice/check`, feedback per sub-question. Shows a loading state and a retry button on retryable errors without clearing the student's answers. Strings in `packages/i18n`.
- Acceptance Criteria:
  - [ ] Each sub-question shows its own correct or incorrect state after Έλεγχος (Playwright)
  - [ ] A retryable error shows a retry button and keeps the typed answers (Playwright)
  - [ ] Neither the page HTML nor the network responses before Έλεγχος contain the answer or solution (Playwright)

### S03-T16 — Choice, Σωστό/Λάθος, numeric, fill-in and free-text inputs
- Owner: frontend
- Status: TODO
- Depends on: S03-T07, S03-T12, S03-T15
- Description: Objective 2. Inputs for choices, Σωστό/Λάθος, numeric, fill-in-the-blank and free text. For free-text and proof questions the model answer and marking criteria appear as a checklist only after the student submits, using the full-solution reveal. The student self-assesses (Σωστό / Μερικώς / Λάθος) and it is sent with the attempt.
- Acceptance Criteria:
  - [ ] Choice, Σωστό/Λάθος, numeric and fill-in inputs each submit and show correctness (Playwright, one test per type)
  - [ ] The model answer and criteria are hidden until the free-text answer is submitted (Playwright)
  - [ ] The self-assessment value is saved on the attempt (test)

### S03-T17 — MathLive math input
- Owner: frontend
- Status: TODO
- Depends on: S03-T15
- Description: Objective 2. Math answer field with the MathLive virtual keyboard, mobile friendly. Submits LaTeX/MathJSON to `POST /practice/check`. The keyboard can be dismissed and does not cover the field or feedback on a 360px screen.
- Acceptance Criteria:
  - [ ] Typing `2(x+1)` with the keyboard and tapping Έλεγχος shows correct when the expected answer is `2x+2` (Playwright)
  - [ ] At 360px with the keyboard open, the answer field and feedback stay in view (Playwright bounding-box check)

### S03-T18 — Drag-and-drop matching input
- Owner: frontend
- Status: TODO
- Depends on: S03-T15
- Description: Objective 2. Matching: drag items onto targets, submitting the mapping. A keyboard alternative (select item, then select target) is required.
- Acceptance Criteria:
  - [ ] Mouse drag matches an item to a target and submits the mapping (Playwright)
  - [ ] The same matching is completed with the keyboard only (Playwright)

### S03-T19 — Step-by-step reveal UI (Υπόδειξη, Επόμενο βήμα, Πλήρης λύση)
- Owner: frontend
- Status: TODO
- Depends on: S03-T12, S03-T15
- Description: Objective 2. Three buttons calling the reveal API. Revealed content stays visible, and the number of hints and steps used is shown to the student.
- Acceptance Criteria:
  - [ ] Clicking the buttons in order shows the hint, then the next step, then the full solution (Playwright)
  - [ ] Each click calls the reveal endpoint exactly once (network check)

### S03-T20 — Attempt recording from the player
- Owner: frontend
- Status: TODO
- Depends on: S03-T08, S03-T15
- Description: Objective 4. Opening an exercise starts a practice session. Each Έλεγχος writes one attempt with time spent, hints and steps used, and a client-generated idempotency key.
- Acceptance Criteria:
  - [ ] Each Έλεγχος creates exactly one attempt (Playwright with an API check)
  - [ ] Time spent is measured from page open to submit (unit test on the helper)

### S03-T21 — Bookmarks, notes and "Λάθη μου" pages
- Owner: frontend
- Status: TODO
- Depends on: S03-T13, S03-T15
- Description: Objective 4. "Αποθηκευμένες" list, note editor on the exercise page, "Λάθη μου" list. Greek strings in `packages/i18n`.
- Acceptance Criteria:
  - [ ] Bookmarking adds the exercise to Αποθηκευμένες and removing takes it out (Playwright)
  - [ ] A note saved on one visit is shown on the next visit (Playwright)
  - [ ] An exercise answered wrong appears in Λάθη μου and disappears after a correct answer (Playwright)

### S03-T22 — Offline-tolerant answer queue
- Owner: frontend
- Status: TODO
- Depends on: S03-T20
- Description: Objective 5. If the connection drops, the exercise stays usable. An attempt that cannot be sent is kept in local storage and sent on reconnect with its original idempotency key, so the server stores it once. Grading feedback appears when the check succeeds.
- Acceptance Criteria:
  - [ ] Offline, the exercise stays usable and the student sees a "saved, will send" message (Playwright offline mode)
  - [ ] After reconnect the queued attempt is sent once and the database holds one row for it (Playwright)

### S03-T23 — Dark mode and 360px layout pass
- Owner: frontend
- Status: TODO
- Depends on: S03-T06, S03-T16, S03-T17, S03-T18, S03-T19, S03-T21
- Description: Objective 5. Dark mode and a 360px-wide layout for browse, tree, player and the notes/mistakes pages.
- Acceptance Criteria:
  - [ ] Browse, tree, player and notes pages have no horizontal scroll at 360px (Playwright)
  - [ ] axe-core finds no color-contrast violations in dark mode on these pages (axe check)

### S03-T24 — Keyboard navigation and screen-reader support
- Owner: frontend
- Status: TODO
- Depends on: S03-T03, S03-T06, S03-T16, S03-T17, S03-T18, S03-T19
- Description: Objective 5. Visible focus and a keyboard path through browse, filters and player. Math is readable by screen readers through MathML. Feedback is announced through an ARIA live region.
- Acceptance Criteria:
  - [ ] Browse → open → answer → check → reveal is completable by keyboard only (Playwright)
  - [ ] axe-core reports no serious or critical violations on the browse and player pages (axe check)
  - [ ] Feedback renders inside an element with `role="status"` (test)

### S03-T25 — E2E tests for each answer type
- Owner: frontend
- Status: TODO
- Depends on: S03-T16, S03-T17, S03-T18, S03-T20
- Description: Deliverable. Playwright E2E for choices, Σωστό/Λάθος, numeric, math, matching, fill-in and free text. Runs in CI.
- Acceptance Criteria:
  - [ ] One passing E2E test per answer type runs in CI
  - [ ] Each test covers one correct and one incorrect answer

### S03-T26 — Staging practice loop for the seed subjects
- Owner: backend
- Status: TODO
- Depends on: S03-T10, S03-T22, S03-T25, S01-T04
- Description: Deliverable. Seed published exercises for the seed subjects covering each answer type, deploy the API and grader to staging, and run a smoke script. Blocked until S01-T04 (deploy pipeline) is DONE, which itself waits on S01-T03 (BLOCKED: AWS account).
- Acceptance Criteria:
  - [ ] Smoke script on staging goes browse → answer → check → reveal for one exercise of each answer type
  - [ ] The grader service is reachable from the API on staging
