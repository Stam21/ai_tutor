# S03-T06 Filter panel and ready-made set chooser

Builds on `docs/design/S03-T29-ui-redesign.md` (tokens, `.chip`, exercise row, pager, 768+ two-column browse) and `S03-T03-browse-tree.md`. Page: `apps/web/app/lysari/[subject]/page.tsx`. Nothing in those files changes except where stated here.

## 1. Purpose and user

Greek student, 15-18, on a phone (360px), often in dark mode. They narrow the exercise list (difficulty, source, unsolved, this year's syllabus) or pick a ready-made set in at most 2 taps, and can send the filtered URL to a friend or reload it. Anonymous visitors can use every filter except "unsolved only".

## 2. API contract (checked in `public.ts` and `public.controller.ts`)

- `difficulty` 1-5; `source` one of `Πανελλαδικές`, `Τράπεζα Θεμάτων`, `original`; `unsolved=true|false` (401 without a session); `inSyllabus=true|false`; `chapter`, `section` positive int; `set` = `past_papers_by_chapter` | `chapter_review`; `limit`; `offset`.
- `set=chapter_review` without `chapter` is a 400. `set=past_papers_by_chapter` fixes `source=Πανελλαδικές`; `source` is ignored when any `set` is present.
- UI rules that follow: (a) `Επανάληψη κεφαλαίου` is disabled until a chapter is selected; (b) while a set is selected the source control is disabled; (c) selecting a set drops `source` from the URL; (d) `page` resets to 1 on every filter change.

## 3. URL state

- The query string is the only state. The page is a server component and parses `searchParams` with the strict patterns it uses today (an invalid value is ignored, never an error). Params: `chapter`, `difficulty`, `source`, `set`, `unsolved=true`, `inSyllabus=true`, `page`. Absent means off; never write `=false`.
- Every control is a `<Link>`: no JS, no Apply button. One helper builds the href from the current params with one param changed and applies rules (a)-(d).
- Toggles (unsolved, syllabus): the link removes the param when on and adds `=true` when off. Single-choice controls (difficulty, source, set): the `Όλες` chip removes the param.
- **Reset** (`el.lysari.clearFilters`) links to the URL that keeps `chapter` and removes `difficulty, source, set, unsolved, inSyllabus, page`. It shows only when at least one of those is set. The empty-state link uses the same URL (today it also drops `chapter`; change it).
- Reload and share: the same URL gives the same panel and list, rendered on the server. Exercise links keep `?from=<this URL>` (existing), so Back from the player restores the filters.
- Anonymous with `?unsolved=true`: ignore the param (do not send it to the API), show the control disabled and not selected. No redirect.
- shortcut: filters navigate (full RSC request) and do not fetch in place; upgrade if slow mobile latency is reported. Use `scroll={false}` on filter links.

## 4. Layout

**360px** (one column, `main` padding 16px):

1. Breadcrumb, h1, count, `Δες ανά κεφάλαιο` (existing).
2. **Set chooser**, always visible: label `el.lysari.set` (14px `--muted`), then a chip row (`.chips`, `overflow-x:auto` inside its own container, gap 8px): `Όλες`, `Πανελλαδικές ανά κεφάλαιο`, `Επανάληψη κεφαλαίου`. 44px chips, exactly one selected (`--accent-soft`, `--accent` text, `aria-current="true"`). Chips, not a segmented control: three labels of 6-25 characters do not fit equal-width segments at 360.
3. **Filter disclosure**: native `<details class="filters">`, closed by default so the results stay near the top. `<summary>` 48px, `--surface`, 1px `--border`, radius 12, padding 0 16px: `Φίλτρα`, a `.badge` with `el.lysari.activeCount(n)` (only if n > 0), chevron right. n counts `difficulty, source, unsolved, inSyllabus` (not set, not chapter).
4. Inside (`--surface` card, padding 16, gap 16 between groups), in order: Δυσκολία (chips `Όλες`, `1`..`5`, existing), Πηγή (chips `Όλες` plus the three sources), two toggle chips (`Μόνο άλυτες`, `Ύλη της χρονιάς`), each a 44px row with its hint under it, then `Καθαρισμός φίλτρων` (`.btn.secondary`, full width, 44px) if any filter is active.
5. Chapter list (existing `<details>` list), then the results.

- No horizontal page scroll; only chip rows scroll inside their own container.

**768px and up** (T29 two columns, 18rem left):

- Left column, sticky `top: 80px`, `max-height: calc(100vh - 96px)`, `overflow-y:auto`: set chooser, Φίλτρα (rendered `open`, chevron hidden, summary not clickable), chapter list. Chips wrap (`flex-wrap:wrap`); no inner scroll.
- Results column: count, active-filter row (section 6), list, pager.

## 5. Components

Reuse `.chips`/`.chip`, `.badge`, `.btn.secondary`, `.notice`, `.card`, `.hint`, `.label`, `.sr`, exercise row, pager, `ChevronIcon`. New (server, no state): `filters.tsx` in the subject folder with the set chooser, the disclosure and the href helper. Signed-in check on the server from the request cookie, using the helper the player page uses; not `authClient` (it would flash an enabled control).

## 6. Controls and states

| control         | selected                                                   | disabled                                                  |
| --------------- | ---------------------------------------------------------- | --------------------------------------------------------- |
| Set chip        | `aria-current="true"`, `--accent-soft`                     | `Επανάληψη κεφαλαίου` with no chapter; hint under the row |
| Difficulty chip | `aria-current="true"`                                      | never                                                     |
| Source chip     | `aria-current="true"`                                      | all but `Όλες`, when a set is selected; hint              |
| Unsolved toggle | `aria-current="true"` plus check icon (never colour alone) | anonymous; hint with sign-in link                         |
| Syllabus toggle | same                                                       | never (see section 11)                                    |

- Disabled markup: `<button type="button" class="chip" aria-disabled="true" aria-describedby="<hint id>">`. Not `disabled`, so it stays focusable and the hint is read. A click does nothing. Style: `--muted` text, `--card` fill, dashed `--border`, no hover.
- Hint: 14px `--muted` `.hint` text directly after the control, always visible (no tooltip), carrying the `id`. For anonymous it ends with a `Σύνδεση` link to the sign-in page (outside the button).
- Loading: `loading.tsx` (T29) covers the list; the panel is not skeletonised.
- Empty: existing `.card` with `el.lysari.empty` and the reset link; the panel stays visible.
- Error: existing `error.tsx` (`role="alert"` plus retry). Invalid params never cause it because they are sanitised first. If the API returns 401 for `unsolved` (session expired), render the list without that filter and a `.notice role="alert"` with `el.lysari.unsolvedSession`.
- Active-filter row (results column, only when n > 0): `el.lysari.activeFilters`, then one link chip per active filter (`Δυσκολία 3 ×`, 44px, `aria-label` `el.lysari.removeFilter(name)`). Optional; skip first if time is short.
- Success: none.

## 7. Dark mode

Variables only, no hex. Panel and disclosure `--surface` with `--border`; chips `--card`; selected `--accent-soft` fill with `--accent` text; disabled and hints `--muted`; error `--err`; focus ring 2px `--accent`. No shadows. Selection is shown by fill, `aria-current` and (toggles) the check icon.

## 8. Copy (add under `el.lysari`; existing `filters`, `difficulty`, `allDifficulties`, `source`, `clearFilters`, `empty`, `retry` stay)

| key                            | Greek                                                               |
| ------------------------------ | ------------------------------------------------------------------- |
| `el.lysari.set`                | Έτοιμο σετ                                                          |
| `el.lysari.setAll`             | Όλες                                                                |
| `el.lysari.setPastPapers`      | Πανελλαδικές ανά κεφάλαιο                                           |
| `el.lysari.setChapterReview`   | Επανάληψη κεφαλαίου                                                 |
| `el.lysari.setChapterHint`     | Διάλεξε πρώτα ένα κεφάλαιο.                                         |
| `el.lysari.allSources`         | Όλες                                                                |
| `el.lysari.sourceHint`         | Το σετ ορίζει την πηγή.                                             |
| `el.lysari.sourceName(s)`      | `Πανελλαδικές` / `Τράπεζα Θεμάτων` / `original` shown as Πρωτότυπες |
| `el.lysari.unsolved`           | Μόνο άλυτες                                                         |
| `el.lysari.unsolvedHint`       | Συνδέσου για να βλέπεις μόνο τις ασκήσεις που δεν έχεις λύσει.      |
| `el.lysari.unsolvedLogin`      | Σύνδεση (reuse an existing `el.auth.*` key if one exists)           |
| `el.lysari.unsolvedSession`    | Η σύνδεσή σου έληξε. Το φίλτρο «Μόνο άλυτες» δεν εφαρμόστηκε.       |
| `el.lysari.inSyllabus`         | Ύλη της χρονιάς                                                     |
| `el.lysari.activeCount(n)`     | `1 ενεργό` / `${n} ενεργά`                                          |
| `el.lysari.activeFilters`      | Ενεργά φίλτρα                                                       |
| `el.lysari.removeFilter(name)` | `Αφαίρεση φίλτρου ${name}`                                          |

## 9. Accessibility

- Each group is `role="group"` with `aria-labelledby` its visible label (existing difficulty pattern); the toggles group is labelled `el.lysari.filters`.
- Disabled control: focusable, `aria-disabled="true"`, `aria-describedby` to the visible hint, so a screen reader says the name, "ανενεργό" and the Greek hint.
- Focus order: set chooser, Φίλτρα summary, then (when open) difficulty, source, toggles, reset, chapter list, active-filter row, results, pager. Native `<details>`: Enter or Space toggles.
- Navigation reloads the page, so announce the result: put `<p class="sr" role="status">` with `el.lysari.count(n)` before the list. Do not move focus.
- The count badge is real text in the summary ("Φίλτρα 2 ενεργά"), no `aria-label` override.
- Targets 44px; text 4.5:1; chip borders and ring 3:1. Reduced motion: no chevron rotation.
- Keyboard only: Tab to a chip, Enter follows it, URL and list update; the reset link restores the unfiltered list.

## 10. Playwright (360x740 and 1280x800, light and dark)

- Click difficulty 3: URL has `difficulty=3`, every row shows 3 dots. Reload: the chip is still `aria-current`, same rows.
- Anonymous: `Μόνο άλυτες` has `aria-disabled="true"` and `aria-describedby` resolving to the Greek hint; clicking leaves the URL unchanged; `?unsolved=true` loads without a 401.
- `Πανελλαδικές ανά κεφάλαιο` sets `set=`, source chips disabled. `Επανάληψη κεφαλαίου` is disabled with no chapter and enabled after choosing one.
- Reset keeps `chapter` and clears the rest. `scrollWidth <= clientWidth`.

## 11. Open questions for the engineer

- `inSyllabus=true` with no current syllabus: the controller passes `undefined` ids. Check whether the filter then does nothing or returns all; if nothing happens, hide the toggle or add a hint. Raise it before building.
- The server `api()` helper must forward the cookie for `unsolved` calls (signed-in only).
