# S04-T19 — "Εξάσκηση για μένα" (/lysari/gia-mena)

## 1. Purpose and user

Greek student (15–18), signed in. Gets one exercise at a time picked by the API (weak objective, due review, or a start pick), with a one-line reason. Anonymous users see a sign-in prompt.

## Data (no API change needed)

- Subjects: `subjects()` from `apps/web/lib/lysari.ts` (`{id, slug, name}`). `/next` takes the numeric `id`.
- Objective name: NOT in `/next`. `GET /api/subjects/:id/tree` (`subjectTree`) nests subject > books > chapters > sections > topics > `objectives[]`, each `{id, topicId, description}`. Look up `objectiveId` and use `description` as the name. If not found, fall back to the generic weak text (`adaptive.reasonWeakNoName`). Use the existing public `/api/subjects/:id/tree` (the web tree page already loads it). No `objectiveName` field needed.
- Exercise: `/next` returns `exercise.id`. Load the detail with `GET /api/exercises/:id` (same as `askisi/[id]/page.tsx`).

## 2. Layout

Route: `apps/web/app/lysari/gia-mena/page.tsx` (server, reads `?subject=<slug>`, cookie via `headers()`) plus one client file `next-button.tsx`. The flow is URL-driven, so no client fetching and no new state library.

- `signedIn(cookie)` false: Breadcrumb, h1, `<SignInPrompt />` with message override (see Components). Stop.
- No `?subject`: Breadcrumb (Εξάσκηση: `/lysari` > `el.adaptive.title`), h1, `.hint` intro, subject picker.
- With `?subject=slug`: server calls `api('/progress/next?subject=<id>', cookie)`. Do NOT use `api()` on a 404 (it calls notFound()). Use a direct `fetch` and handle 404 as the empty state (note in the code: shortcut, a 404 here means "nothing to practise", not a missing page).

360px (single column, padding as the existing `lysari` pages, no horizontal scroll):

1. Breadcrumb. 2. h1. 3. `.hint` intro (`--s2` below h1).
2. Subject picker: `.grid` of `Link.card.card-link.subject` copied from `/lysari/page.tsx` (tile letter, name, chevron), href `/lysari/gia-mena?subject=<slug>`, min height 44px. 1 column at 360px, auto-fit columns at 768px and up (existing `.grid`).
3. Exercise view: a "reason" `.notice` (see states), full width, then the same `.player` block as `askisi/[id]/page.tsx` (statement `section.card`, `<Player>`, `<NoteEditor>`), then a row with "Επόμενη" (`.btn`, full width at 360px, auto width at 768px and up) and "Άλλο μάθημα" (`.btn.secondary`, link to `/lysari/gia-mena`). Stack with `.row` and `gap: var(--s2)`.
   768px and up: content max width as on the exercise page; buttons side by side, left-aligned.

## 3. Components (reuse)

- `Breadcrumb`, `SignInPrompt`, `.grid`/`.card-link.subject`, `.notice`, `.hint`, `.btn`, `.btn.secondary`, `.skeleton-card`, `.player`, `ExerciseRenderer`, `Player`, `NoteEditor`, `BookmarkToggle`.
- Embed without duplicating: extract the body of `askisi/[id]/page.tsx` (the `.title-row` through `NoteEditor`, lines 35–47) into a server component `ExerciseView({ id })` in `apps/web/app/lysari/askisi/[id]/exercise-view.tsx` that does the `/exercises/:id` load. Both pages render it. The gia-mena page passes `exercise.id`. The player remains a client component keyed by `key={exercise.id}`, so state resets on Επόμενη.
- `SignInPrompt`: add an optional `message?: string` prop (default `el.library.signIn`) so gia-mena passes `el.adaptive.signIn`. Keep the `data-testid="library-signin"`.
- "Επόμενη": a plain `<Link>` styled `.btn` to `/lysari/gia-mena?subject=<slug>&n=<exercise.id>`. The `n` param is ignored by the server but forces a fresh render. `no-store` is already set by `api()`. A server-side navigation, so no client component is needed. "Different exercise after an answer is checked": the API excludes the just-attempted exercise once the attempt is recorded. Enabled always, never disabled, so users can skip. (`next-button.tsx` is therefore not needed.)
- Entry link on `/lysari`: add a `.chip` in `.lib-chips` first, with an existing icon (`StarIcon` or another from `../icons`), text `el.adaptive.title`, href `/lysari/gia-mena`.

## 4. States

- Reason line (above the exercise, `.notice`, `aria-live` not needed since it is server-rendered):
  - `weak_objective`: `Γιατί αυτή; Δυσκολεύεσαι στο: «<description>»`.
  - `review`: `Γιατί αυτή; Ώρα για επανάληψη.`
  - `start`: `Γιατί αυτή; Ας ξεκινήσουμε.`
  - Prefix "Γιατί αυτή;" in `<strong>`.
- Loading: `gia-mena/loading.tsx` copy of `lysari/loading.tsx` (role="status", `.skeleton-card` x2) and `aria-label={el.adaptive.loading}`.
- Empty (404 from `/next`): `.notice` with `adaptive.empty` and a `.btn.secondary` link back to the picker. Not `role="alert"`.
- Unknown `?subject` slug: show the picker (ignore the bad value).
- Error (other non-2xx / network): fall through to `lysari/error.tsx` (existing, role="alert"). 401 from `/next` is treated as the anonymous state.
- Disabled: none. Success: the player's own feedback; no extra banner.
- No subjects: reuse `el.lysari.noSubjects`.

## 5. Dark mode

Only existing variables via the reused classes (`--card`, `--surface`, `--fg`, `--border`, `--accent`, `--s2`, `--s3`, `--radius`). No new CSS expected. If a rule is needed (e.g. `.reason strong { color: var(--accent) }`), it uses variables only.

## 6. Copy (namespace `adaptive`)

| Key                          | Greek                                                                      |
| ---------------------------- | -------------------------------------------------------------------------- |
| el.adaptive.title            | Εξάσκηση για μένα                                                          |
| el.adaptive.intro            | Διάλεξε μάθημα και θα σου προτείνουμε την άσκηση που σε βοηθά περισσότερο. |
| el.adaptive.why              | Γιατί αυτή;                                                                |
| el.adaptive.reasonWeak(name) | Δυσκολεύεσαι στο: «{name}»                                                 |
| el.adaptive.reasonWeakNoName | Έχεις δυσκολία σε ένα κομμάτι της ύλης.                                    |
| el.adaptive.reasonReview     | Ώρα για επανάληψη.                                                         |
| el.adaptive.reasonStart      | Ας ξεκινήσουμε.                                                            |
| el.adaptive.next             | Επόμενη                                                                    |
| el.adaptive.otherSubject     | Άλλο μάθημα                                                                |
| el.adaptive.empty            | Δεν υπάρχει άσκηση για εξάσκηση σε αυτό το μάθημα ακόμα.                   |
| el.adaptive.signIn           | Συνδέσου για να σου προτείνουμε ασκήσεις.                                  |
| el.adaptive.loading          | Φόρτωση άσκησης                                                            |

## 7. Accessibility

- h1 is the single page heading. The exercise h1 (title) from `ExerciseView` is demoted: on this page the page h1 stays `el.adaptive.title` and the exercise title is an h2 (give `ExerciseView` a `headingLevel` prop, or render the title as h2 here).
- Focus order: breadcrumb, picker links, reason line (not focusable), statement, answer inputs, check, note, Επόμενη, Άλλο μάθημα. After Επόμενη, the new page renders and focus goes to the h1 (`tabIndex={-1}` plus autofocus on a `.sr-only`-less h1 is optional: shortcut, the browser resets focus to the document on navigation).
- All links and buttons are real `<a>`/`<button>`, Enter/Space work, with targets of at least 44px. The existing focus ring is kept.
- Contrast: `.notice` and `.btn` variables already meet AA in both themes. Do not convey the reason by colour alone (the text carries it).
- Playwright hooks: `data-testid="gia-mena-reason"` on the reason line, `data-testid="gia-mena-next"` on Επόμενη (on the Link), `data-testid="gia-mena-empty"` on the empty notice.
