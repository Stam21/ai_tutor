# Sprint 2 — Curriculum & Knowledge Base

**Goal:** All exam knowledge has a home. The content team can author, review and publish exercises with math, images and step-by-step solutions.

## Objectives

1. **Curriculum schema** (`curriculum.*`, see architecture §3.1)
   - School type → class → subject → book → chapter → section → topic → learning objective. Orientation groups link to subjects many-to-many, per class (Φυσική Γ' is in both Θετικές and Υγείας; ΝΓ&Λ is in all four groups).
   - Prerequisite graph between objectives (adjacency table + recursive CTE queries).
   - Syllabus versions per exam year (εξεταστέα ύλη), marking which objectives are in scope.
   - Seed 5 Γ' Λυκείου subjects: **Νεοελληνική Γλώσσα και Λογοτεχνία, Μαθηματικά, Φυσική, Χημεία, Βιολογία**. ΝΓ&Λ is examined in every group, and these 5 cover the Θετικές and Υγείας groups completely, so those students find all four of their exam subjects. Next come Αρχαία Ελληνικά, Ιστορία, Λατινικά, Οικονομία (ΑΟΘ) and Πληροφορική. Α'/Β' content follows once the Γ' groups are complete.
2. **Exercise content model** (`content.*`, see architecture §3.2)
   - `packages/content-schema`: Zod schemas for blocks (`text` with Markdown + LaTeX, `image`, `table`, `part`, `graph` via a JSXGraph/Desmos-style config, `code` for Πληροφορική) and answer specs (`mcq`, `true_false`, `numeric`, `expression`, `fill_blank`, `matching`, `ordering`, `free_text`).
   - Versioning: edits create a new `exercise_version`. Published versions are immutable.
   - Metadata: difficulty, source (e.g. "Πανελλαδικές 2022 – Θέμα Γ"), tags, objectives, license, estimated time.
3. **Authoring CMS** (admin area in `apps/web`)
   - Block editor with live KaTeX preview and a MathLive formula input.
   - Image upload to S3 through presigned URLs, with Greek alt text required (accessibility).
   - Workflow: `draft → review → published`. A second person must approve. Comments on drafts.
   - Preview exactly as the student will see it.
4. **Import pipeline (v1)**
   - Import from Word (.docx) and LaTeX into draft exercises for human cleanup. pandoc converts Word equations (OMML) to LaTeX but **not MathType objects**, which most Greek teachers use. Authors convert those first with MathType's "Convert Equations" command (to LaTeX). PDFs and scans go through a math OCR service (e.g. Mathpix), always with human review.
   - Bulk import of past Panellinies papers and Τράπεζα Θεμάτων (check reuse terms and keep attribution).
5. **Search index**
   - Meilisearch index of published exercises (Greek accent-insensitive), filterable by subject, chapter, difficulty, source and year.
6. **Content read API**
   - `GET /subjects`, `/subjects/:id/tree`, `/exercises?filters`, `/exercises/:id` (current published version).
   - Statements of free exercises are cached in Redis and at the CDN (keyed by version). Answer keys, solutions and paid content are served only by the API after an access check, never from the public CDN.

## Deliverables
- About 150 exercises imported from the authors' Sprint 1 work. Target for the MVP (end of Sprint 4): **500 published exercises** across the seed subjects, all with step solutions.
- CMS usable by non-engineers.

## Acceptance criteria
- An exercise with formulas, an image and 3 sub-questions renders identically in the CMS preview and the student view.
- Searching "παραγωγος" finds "Παράγωγος".
- Editing a published exercise never changes what past attempts reference.

## Risks
- **Content volume is the real bottleneck, not code.** Start hiring and contracting authors now.
- Copyright: textbook (Διόφαντος) text cannot be copied wholesale. Use original exercises and public exam papers.
- The exam system changes by ministerial decision: the syllabus changes every year, and the Ministry has been discussing a larger reform of admissions (the "Εθνικό Απολυτήριο"). Classes, groups and syllabus are kept as data (architecture §3.1), so a reform means content work, not a rewrite.

## Task Tracker

### S02-T01 — Content schema package (blocks + answer specs)
- Owner: backend
- Status: TODO
- Depends on: —
- Description: Objective 2. New workspace `packages/content-schema` (TS source, `exports: ./src/index.ts`, like `packages/i18n`). Zod schemas + inferred types for: blocks (`text` Markdown+LaTeX, `image` {mediaId, alt}, `table`, `part` {label, prompt, answerRef}, `graph` JSXGraph config, `code`), answer specs (`mcq`, `multi_select`, `true_false`, `numeric` {value, tolerance, unit?}, `expression`, `fill_blank`, `matching`, `ordering`, `free_text` {modelAnswer, rubric[]}), solution as ordered steps. Exported `exerciseBody`, `solution`, `answerSpec` schemas. Vitest in the package.
- Acceptance Criteria:
  - [ ] A sample 3-part exercise (text with `$...$`, image, parts with mcq/numeric/expression) parses; `image` without `alt` fails
  - [ ] Every `part.answerRef` must exist in the answer spec (refinement + test)
  - [ ] `npx turbo run typecheck test --filter=@ai-tutor/content-schema` passes and the package is in the root turbo pipeline

### S02-T02 — Curriculum module: schema, prerequisite graph, syllabus versions
- Owner: backend
- Status: TODO
- Depends on: —
- Description: Objective 1. `curriculum` Postgres schema + NestJS module in `apps/api/src/curriculum/`: school_type, class, subject, book, chapter, section, topic, learning_objective; orientation_group and `group_subject` (many-to-many per class); `objective_prerequisite` edges; `syllabus_version` (exam year) + `syllabus_objective`. Public service functions: subject tree, groups for a class, prerequisites of an objective (recursive CTE). Migration generated.
- Acceptance Criteria:
  - [ ] Migration creates all tables in schema `curriculum`
  - [ ] Test: prerequisites query returns transitive prerequisites and does not loop on a cycle
  - [ ] Test: Φυσική Γ' can belong to two groups without duplicating the subject row

### S02-T03 — Curriculum seed + identity uses curriculum
- Owner: backend
- Status: TODO
- Depends on: S02-T02
- Description: Objective 1. Idempotent seed loader from JSON files in `apps/api/seed/curriculum/` (run on boot in dev, `npm run seed -w api` otherwise). Seed school types, classes, all orientation groups (Β': 2, Γ': 4), Γ' subjects with correct group mapping (ΝΓ&Λ in all four; Μαθηματικά: Θετικές+Οικονομίας; Φυσική, Χημεία: Θετικές+Υγείας; Βιολογία: Υγείας; Αρχαία, Ιστορία, Λατινικά: Ανθρωπιστικές; Οικονομία, Πληροφορική: Οικονομίας). Chapter trees for the 5 seed subjects may be skeletal and must carry `"verified": false` for the content lead. Replace the hard-coded `GROUPS_BY_CLASS` in `apps/api/src/identity/profile.ts` with a call to the curriculum module's service (no direct table reads from identity) and remove that `shortcut:` comment.
- Acceptance Criteria:
  - [ ] Running the seed twice leaves the same row counts (test)
  - [ ] Group↔subject mapping exactly as above (test)
  - [ ] Existing identity tests still pass; group validation now comes from curriculum data

### S02-T04 — Content module: exercises, versions, author role
- Owner: backend
- Status: TODO
- Depends on: S02-T01, S02-T02
- Description: Objectives 2–3. `content` schema + module: exercise (slug, subject, difficulty 1–5, source, tags, license, status draft|review|published|archived, current_version_id), exercise_version (body, solution, answer_spec JSONB validated with `@ai-tutor/content-schema`), exercise_objective, media. Add `author` role (identity) and an admin/author guard. Endpoints under `/api/cms/exercises`: create, update (draft edits create a new version), get, list with filters. Published versions are immutable.
- Acceptance Criteria:
  - [ ] Invalid body/answer spec → 400 with field errors (test)
  - [ ] Students get 403 on every `/api/cms/*` route (test)
  - [ ] Editing a published exercise creates a new draft version; the published version row is unchanged (test)

### S02-T05 — Review workflow and comments
- Owner: backend
- Status: TODO
- Depends on: S02-T04
- Description: Objective 3. Transitions draft → review → published (and → archived); publishing requires approval by a different author/admin than the version's creator. Comments on an exercise version (author, text, created_at).
- Acceptance Criteria:
  - [ ] Creator approving their own version → 403 (test)
  - [ ] Invalid transitions (e.g. draft → published) rejected (test)
  - [ ] Comments listed in creation order per version (test)

### S02-T06 — Public content read API
- Owner: backend
- Status: TODO
- Depends on: S02-T03, S02-T04
- Description: Objective 6. `GET /api/subjects`, `/api/subjects/:id/tree`, `/api/exercises?subject&chapter&difficulty&source&tag`, `/api/exercises/:id` → current **published** version, statement only (no answer spec, no solution). Cache-Control public for free content keyed by version.
- Acceptance Criteria:
  - [ ] Response of `/api/exercises/:id` contains no answer spec or solution fields (test)
  - [ ] Drafts and review versions are never returned (test)
  - [ ] Pagination with a max page size

### S02-T07 — Media upload
- Owner: backend
- Status: TODO
- Depends on: S02-T04
- Description: Objective 3. `POST /api/cms/media` returns an upload target. S3 presigned PUT when `S3_BUCKET` is set; otherwise a local-disk dev driver (`shortcut:` comment). Validate mime (png/jpeg/webp/svg), max size, and required Greek alt text; store width/height.
- Acceptance Criteria:
  - [ ] Missing alt text or disallowed mime → 400 (test)
  - [ ] Local driver works end to end in dev (upload, then served URL returns the file)

### S02-T08 — Word/LaTeX import to draft exercises
- Owner: backend
- Status: TODO
- Depends on: S02-T04
- Description: Objective 4. `POST /api/cms/import` accepts .docx or .tex; converts to block JSON drafts (one exercise per `Άσκηση`/numbered heading), equations as LaTeX. Pandoc is not installed on the dev machine: use a maintained npm option if one converts Word equations (OMML), otherwise report BLOCKED with what is needed.
- Acceptance Criteria:
  - [ ] Fixture .docx with 2 exercises and a Word equation → 2 drafts with the equation as `$...$` (test)
  - [ ] Fixture .tex → drafts (test)
  - [ ] Imported drafts are status `draft`, never published

### S02-T09 — Greek search (Meilisearch) + normalization
- Owner: backend
- Status: TODO
- Depends on: S02-T06
- Description: Objective 5, includes carried-over S01-T12. Pure `normalizeGreek` (lowercase, strip τόνοι/διαλυτικά, ς→σ) + `slugify` with tests. Index published exercises in Meilisearch on publish (`MEILI_URL`), filterable by subject, chapter, difficulty, source, year; `GET /api/search?q=`. If no Meilisearch binary/server can be used locally, report BLOCKED after finishing the normalization part.
- Acceptance Criteria:
  - [ ] `ΆΣΚΗΣΗ`, `άσκηση`, `ασκηση` normalize equal; slug stable (tests)
  - [ ] Searching `παραγωγος` finds an exercise titled `Παράγωγος` (integration test)

### S02-T10 — Exercise renderer
- Owner: frontend
- Status: TODO
- Depends on: S02-T01
- Description: Objective 3 (preview = student view). One React component in `apps/web` rendering a block document with KaTeX (MathML output for screen readers), images with alt, parts, tables. Used by both CMS preview and student view.
- Acceptance Criteria:
  - [ ] Renders the S02-T01 sample exercise; inline and display math work
  - [ ] Works at 360px and in dark mode; no Greek string outside `packages/i18n`

### S02-T11 — CMS editor with live preview
- Owner: frontend
- Status: TODO
- Depends on: S02-T04, S02-T07, S02-T10
- Description: Objective 3. `/cms` area (author/admin only): exercise list with filters, block editor (add/reorder/remove blocks, MathLive input for formulas, image upload with required alt), metadata form, answer spec and step solution editing, live preview via the renderer.
- Acceptance Criteria:
  - [ ] An author can create a 3-part exercise with formula and image and save it as draft
  - [ ] Students are redirected away from `/cms`
  - [ ] Server validation errors are shown next to fields

### S02-T12 — CMS review workflow UI
- Owner: frontend
- Status: TODO
- Depends on: S02-T05, S02-T11
- Description: Objective 3. Submit for review, approve/publish (hidden for the version's creator), archive, comment thread per version.
- Acceptance Criteria:
  - [ ] The creator never sees an enabled approve button
  - [ ] Comments appear without page reload after posting

### S02-T13 — Student browse view
- Owner: frontend
- Status: TODO
- Depends on: S02-T06, S02-T10
- Description: Objectives 6 + acceptance criteria. `/lysari` (read-only for now): subject → chapter tree, filtered exercise list, exercise page using the renderer. Answering comes in Sprint 3.
- Acceptance Criteria:
  - [ ] The same exercise renders identically in CMS preview and `/lysari` (same component)
  - [ ] Only published exercises are visible

### S02-T14 — Import UI
- Owner: frontend
- Status: TODO
- Depends on: S02-T08, S02-T11
- Description: Objective 4. Upload .docx/.tex in the CMS, show the created drafts with links to edit.
- Acceptance Criteria:
  - [ ] Upload shows created drafts or the server's error in Greek
