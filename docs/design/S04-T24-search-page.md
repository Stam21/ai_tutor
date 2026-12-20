# S04-T24 Search page (`/lysari/anazitisi`)

Note: I could not read the Trello card (no Trello tool available), so this is built from the PM's context and the existing browse code.

## 1. Purpose and user

Greek student (15-18) finds an exercise by typing words from it (typos tolerated, results ranked by similarity). Anonymous allowed (public API). Entry point: a search link/field at the top of `/lysari` (existing page, add one `<Link className="btn secondary" href="/lysari/anazitisi">`). Route: `apps/web/app/lysari/anazitisi/page.tsx` (server, reads `searchParams`) plus one client file `search-box.tsx`.

## 2. Layout (as built)

URL state: `?q=&subject=<slug>&chapter=<id>&difficulty=1-5&source=<SOURCES>&year=YYYY`. Server page validates each (difficulty `/^[1-5]$/`, source in `SOURCES`, year 4 digits 1900-2100, chapter must belong to the chosen subject's tree, q trimmed and cut to 100). Top 20 only (`limit=20`, no pager); when 20 are returned a `p.hint` `el.search.capped` is shown.

360px single column; 768px+ reuses `.browse` (aside + results).

1. `Breadcrumb` Λυσάρι > Αναζήτηση, `<h1>`.
2. One plain GET `<form role="search" method="get">` (no JS, no debounce, no client component): visible `<label for=q>`, `<input type=search name=q maxLength=100>`, submit `btn`.
3. Inside the form, `<details className="filters">` (open when a filter is active) with labelled **selects** (not chips): Μάθημα, Κεφάλαιο (only when a subject is chosen; otherwise a hint to pick a subject and search), Δυσκολία, Πηγή, plus a Έτος text input (`inputMode=numeric`, invalid value shows `role="alert"` hint). Filters apply on submit. A "clear filters" link (keeps q) appears when any filter is active.
4. Results: `p.hint role=status` count, `ul.list` of `li.ex-row` as in browse, linking to `/lysari/askisi/{id}?from=<search URL>`.

## 4. States

- Empty query: no API call, `.card` with `el.search.prompt`.
- No minimum length: any non-empty trimmed query searches (no too-short rule).
- Loading: `loading.tsx` skeleton rows.
- No results: `.card` with `el.search.none(q)` + `noneTip` + clear-filters link when a filter is active.
- Error: page catches the API failure and renders `.card role="alert"` with `el.search.error` and a retry link to the same URL; the form stays usable.

## 5. Dark mode

Only variables: input/select `background: var(--surface)`, `color: var(--fg)`, `border: 1px solid var(--border)` (existing `input, select` rule at globals.css:102 already does this; check it), focus `outline: 2px solid var(--accent)`, chips `--card`/`--accent-soft`/`--accent`, rows `--surface`/`--border`, hint/disabled `--muted`, error card border `var(--err)`. No new colours, no new CSS beyond `.results[aria-busy=true]{opacity:.6}` and a `[type=search]{width:100%;min-height:48px}` rule.

## 6. Copy (`packages/i18n`, new namespace `search`)

| key                                                                                                                                              | Greek                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| el.search.title                                                                                                                                  | Αναζήτηση ασκήσεων                                               |
| el.search.link                                                                                                                                   | Αναζήτηση                                                        |
| el.search.label                                                                                                                                  | Τι ψάχνεις;                                                      |
| el.search.placeholder                                                                                                                            | π.χ. παράγωγος, όριο, ολοκλήρωμα                                 |
| el.search.submit                                                                                                                                 | Αναζήτηση                                                        |
| el.search.subject                                                                                                                                | Μάθημα                                                           |
| el.search.allSubjects                                                                                                                            | Όλα τα μαθήματα                                                  |
| el.search.prompt                                                                                                                                 | Γράψε μια λέξη ή φράση για να βρεις ασκήσεις.                    |
| el.search.chapter / allChapters / chapterHint                                                                                                    | Κεφάλαιο / Όλα τα κεφάλαια / hint to choose a subject            |
| el.search.year / yearHint / badYear                                                                                                              | Έτος / format hint / range error                                 |
| el.search.loading                                                                                                                                | Αναζήτηση…                                                       |
| el.search.none(q)                                                                                                                                | `Δεν βρέθηκαν ασκήσεις για «${q}».`                              |
| el.search.noneTip                                                                                                                                | Δοκίμασε άλλη λέξη ή αφαίρεσε φίλτρα.                            |
| el.search.error                                                                                                                                  | Η αναζήτηση δεν δούλεψε. Δοκίμασε ξανά.                          |
| el.search.capped                                                                                                                                 | Εμφανίζονται οι 20 πιο σχετικές ασκήσεις. Στένεψε την αναζήτηση. |
| el.search.results(n)                                                                                                                             | reuse `el.lysari.count(n)`                                       |
| Reuse from `lysari`: filters, difficulty, allDifficulties, source, allSources, sourceName, clearFilters, retry, difficultyOf, count, breadcrumb. |

## 7. Accessibility

- Visible `<label for=q>`; form has `role="search"`; input `type=search` (native clear button ok), `aria-describedby` points to the hint (`tooShort`/`prompt`).
- Results announced via `p.sr role="status"` with the count (updates after debounce; polite, once per result set, not per keystroke). No-results and prompt text are inside that live region's section; error uses `role="alert"`.
- Result list is a real `ul` of links: Tab moves through rows (one stop per row, whole row is the link). No custom arrow-key roving, no focus stealing: focus stays in the input while typing, results never auto-move focus. Enter in the input submits; `Esc` clears nothing extra (native).
- Focus order: breadcrumb, input, submit, Φίλτρα summary, filter groups, results. On mobile `details` toggles with Enter/Space as in browse.
- Targets at least 44px (chips, select, rows 64px). `aria-current="true"` on active chips plus the existing check-free text style (not colour alone: bold + outline).
- Contrast: use only pairs already approved (`--fg/--surface`, `--accent/--accent-soft`); `--muted` only for hints at 16px.
- Reduced motion: skeleton pulse already disabled; no other animation.
- Playwright spec (engineer): type query, wait for URL `q=`, expect rows; no-result query shows Greek text; mocked 500 shows `role=alert`; 360px has no horizontal overflow; dark scheme screenshot.
