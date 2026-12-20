# S02-T13 Student browse view (`/lysari`)

## 1. Purpose and user

Greek student, 15-18, on a phone. Finds exercises by subject and chapter and reads one. Read-only (answering is Sprint 3). Only published content (API guarantees it; the UI adds no filter for it). Existing nav label: `el.nav.lysari` ("Λυσάρι").

Routes (server components fetching `/api/*`, filters live in the URL so Back and sharing work):

- `/lysari`: subject cards.
- `/lysari/[subject]?chapter=<id>&difficulty=<1-5>&page=<n>`: chapter list plus exercise list.
- `/lysari/askisi/[id]`: exercise page.

## 2. Layout

Reuses `main` (max-width 40rem, padding 1rem). One column at every width. Nothing may scroll sideways, and `.exercise-table` and `.katex-display` keep their own inner scroll.

**360px**

1. `<h1>` (1.5rem) and a breadcrumb line (`.hint`, wraps). Example: Λυσάρι / Μαθηματικά / Κεφάλαιο.
2. `/lysari`: `.grid` of `.card` links, one per subject (min 9rem, so 2 columns at 360px). Each card is a link and the whole card is the tap target, at least 48px high.
3. Subject page, top to bottom:
   - Chapter filter: a native `<select>` (full width, 44px high) with "Όλα τα κεφάλαια" plus the chapters from `/subjects/:id/tree`. Nested chapters show as indented options, with 2 non-breaking spaces per level.
   - Difficulty filter: `<select>` with "Όλες" and 1-5.
   - Both sit in a GET `<form>` and the button is `.btn.secondary` "Εφαρμογή". There is no JS requirement.
   - Result count (`.hint`).
   - Exercise list `<ul>`, no bullets, gap 0.75rem. Each item is a `.card` that is one `<a>`: title (bold, up to 2 lines), then `<small>` with chapter, source and difficulty.
   - Pager: "Προηγούμενη" and "Επόμενη" as `.btn.secondary` links in a `.row`, 10 per page (limit=10, offset=(page-1)*10).
4. Exercise page: breadcrumb, `<h1>` title, a meta line (`.hint`: difficulty, source, tags), `<ExerciseRenderer body={...}/>` with no wrapper that restyles it, then a `.btn.secondary` "Πίσω στη λίστα" that links back to the filtered list URL.

**768px and up**
Same `main` width. The two selects sit side by side in a `.row`, each with flex 1 1 14rem. Subject cards stay on `.grid` (3 columns). No sidebar tree is planned for now (see shortcut below).

shortcut: the chapter tree is a flat indented `<select>`, not an expandable tree. Upgrade when there are more than about 30 chapters per subject.

## 3. Components

Reuse:

- `ExerciseRenderer` from `apps/web/app/exercise-renderer.tsx`, imported unchanged. The CMS preview must use the same import and the same `.exercise` CSS, with nothing page-specific around it. This satisfies the "renders identically" criterion.
- `.card`, `.grid`, `.row`, `.btn`, `.btn.secondary`, `.hint`, `.error`, `.notice`, and the global `label`, `select` and `form` styles.

New (small, local to `apps/web/app/lysari/`):

- `Breadcrumb`: a `<nav aria-label>` with an `<ol>`.
- `ExerciseListItem`: a `.card` link, used only by the list.

No new CSS file. Add only `.list { list-style: none; padding: 0; display: grid; gap: .75rem }` and `.crumbs` (flex wrap, gap .25rem) to `globals.css`.

## 4. States

- Default: as in section 2.
- Loading: use Next `loading.tsx` for each route, showing `<p role="status">` "Φόρτωση…". No skeletons.
- Empty (no exercises for the filters): `.card` with the empty text and a `.btn.secondary` "Καθαρισμός φίλτρων" that links to the subject URL without params. An empty subject list shows the no-subjects text.
- Error (API failed): `<p role="alert" className="error">` with the text and a "Δοκίμασε ξανά" link to the same URL. Put it in `error.tsx` for each route.
- Not found or unpublished exercise (the API returns 404): `notFound()` gives a page with the not-found text and a link back to `/lysari`.
- Disabled: "Προηγούμενη" on page 1 and "Επόμενη" on the last page are not links. Render them as `<span class="btn secondary" aria-disabled="true">` with opacity .6.
- Success: there are no writes, so there is no success state.

## 5. Dark mode

Only the variables from `globals.css` are used: `--bg`, `--fg`, `--muted`, `--card`, `--accent`, `--accent-fg`, `--err`, `--warn-bg`, `--warn-fg`. Card text is `--fg` on `--card`, meta text is `--muted`, links are `--accent`, errors are `--err`. No hex values. KaTeX inherits `--fg`. The `prefers-color-scheme` media query already switches these.

## 6. Copy (add under `el.lysari` in `packages/i18n`)

| Key                       | Greek                                                           |
| ------------------------- | --------------------------------------------------------------- |
| el.lysari.title           | Λυσάρι                                                          |
| el.lysari.pickSubject     | Διάλεξε μάθημα                                                  |
| el.lysari.noSubjects      | Δεν υπάρχουν μαθήματα ακόμη.                                    |
| el.lysari.chapter         | Κεφάλαιο                                                        |
| el.lysari.allChapters     | Όλα τα κεφάλαια                                                 |
| el.lysari.difficulty      | Δυσκολία                                                        |
| el.lysari.allDifficulties | Όλες                                                            |
| el.lysari.apply           | Εφαρμογή                                                        |
| el.lysari.count           | {n} ασκήσεις (use a function `(n) => ...`, singular "1 άσκηση") |
| el.lysari.source          | Πηγή                                                            |
| el.lysari.tags            | Θέματα                                                          |
| el.lysari.empty           | Δεν βρέθηκαν ασκήσεις με αυτά τα φίλτρα.                        |
| el.lysari.clearFilters    | Καθαρισμός φίλτρων                                              |
| el.lysari.prev            | Προηγούμενη                                                     |
| el.lysari.next            | Επόμενη                                                         |
| el.lysari.page            | Σελίδα {n}                                                      |
| el.lysari.back            | Πίσω στη λίστα                                                  |
| el.lysari.loading         | Φόρτωση…                                                        |
| el.lysari.error           | Κάτι πήγε στραβά. Δεν φορτώθηκαν τα δεδομένα.                   |
| el.lysari.retry           | Δοκίμασε ξανά                                                   |
| el.lysari.notFound        | Η άσκηση δεν βρέθηκε.                                           |
| el.lysari.breadcrumb      | Πλοήγηση                                                        |
| el.lysari.filters         | Φίλτρα                                                          |

Difficulty is shown as "Δυσκολία 3/5" (key `el.lysari.difficultyOf`, `(d) => ...`). The existing `el.exercise.*` keys are not changed. The `<title>` of each page is built from the subject or exercise title plus `el.lysari.title`.

## 7. Accessibility

- One `<h1>` per page. The list uses `<ul>`, and the subject and chapter filters are `<label>`s wrapping a `<select>` (the global `label` style).
- The filter `<form>` has `aria-label` = `el.lysari.filters`. The breadcrumb `<nav aria-label>` = `el.lysari.breadcrumb`, and the current item has `aria-current="page"`.
- Each card link's accessible name is the title, and the meta is inside the same link, so it is read together.
- Tab order follows the visual order: breadcrumb, filters, apply, list, pager.
- Every target is at least 44x44px. The focus ring is the browser default and is never removed (`outline` is not set to none).
- Contrast: `--fg` on `--bg` and `--card`, and `--accent` on `--bg`, are above 4.5:1 in both themes. `--muted` is only used on `--bg`, for text at least 0.9rem. Do not put `--muted` on `--card` for key information (the difficulty and source meta in a card use `--fg` at 0.9rem).
- Loading uses `role="status"`, errors use `role="alert"`, and a disabled pager item uses `aria-disabled`.
- The renderer already gives math as MathML, images need `alt`, and tables use `scope`. This view adds nothing there.
