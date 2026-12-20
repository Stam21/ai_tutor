# S03-T21 Αποθηκευμένες, σημειώσεις, Λάθη μου

## 0. Scope and data (read first)

Acceptance criteria (exact): (1) bookmarking adds the exercise to Αποθηκευμένες and removing takes it out; (2) a note saved on one visit is shown on the next; (3) an exercise answered wrong appears in Λάθη μου and disappears after a correct answer. All three need Playwright.

- The task text gives two lists and one editor: **Αποθηκευμένες page**, **Λάθη μου page**, **note editor on the exercise page** (`/lysari/askisi/[id]`). There is no notes list page. A "all my notes" page would need a missing `GET /api/practice/notes` (list); it is NOT designed here.
- Bookmark toggle (star button) also goes on the exercise page, next to the h1, so criterion 1 can start there.
- The practice API returns ids only. Titles and subjects come from `GET /api/exercises/:id` once per id, fetched in parallel, cached by the browser (ETag, 300s). This is acceptable up to about 20 rows. Beyond that the page needs the **missing batch read `GET /api/exercises?ids=1,2,3`** (extend `publicQuery` with `ids`, max 50, returns the list-row shape plus subject name). Until then: `// shortcut: N+1 fetch, replace when a user has more than 20 saved items`. Show the first 20 rows with a `Δείξε περισσότερα` button.
- `GET /exercises/:id` returns 404 for an unpublished exercise: that row shows `el.library.unavailable` (no link) and, on Αποθηκευμένες, still has the remove button.

## 1. Purpose and user

Greek student, 15-18, on a phone, revising: come back to saved exercises, re-do mistakes, read own notes.

## 2. Routes and entry points

- `/lysari/apothikevmena` (h1 `Αποθηκευμένες`) and `/lysari/lathi` (h1 `Λάθη μου`). Static segments beat `[subject]`; subject ids are numeric, so no clash.
- Entry: on `/lysari` above the subject grid, two 44px link chips with a 20px icon (`icons.tsx`, add star and alert-circle SVGs): `Αποθηκευμένες`, `Λάθη μου`. Same two links as cards on `/pinakas`. The tab bar stays at 4 tabs; Λυσάρι is the active tab on both pages (`aria-current="page"`).
- Breadcrumb (existing): `Λυσάρι › Αποθηκευμένες`.

## 3. Layout

360px: h1 (24px), one-line intro (`--muted`), then a `<ul>` of rows with 8px gap, no horizontal scroll. 768px+: the same single column, max-width 44rem, h1 28px.

- **Row** (`<li>`, `--surface`, 1px `--border`, `--radius`, padding 12/16, min-height 64px; the T29 exercise row look). Left: the title link (16px, 2 lines max, whole text area is the `<a>` to `/lysari/askisi/[id]`) and a meta line (14px `--muted`: subject name). Right (bookmarks only): remove button, 44x44, star-filled icon, `--accent`, `.btn.secondary` style, `aria-label` = `el.library.removeLabel(title)`. At 360 the title wraps; the button never shrinks.
- Mistakes rows have no remove action (a correct answer removes them). Right side: nothing. Meta line adds nothing else (shortcut: no attempt date until the API returns it).

## 4. Note editor (on the exercise page, card under the answer card)

- Card `Η σημείωσή μου` (h2 20px). Label (visible) `el.library.noteLabel`, `<textarea>` 100% width, min-height 120px, `rows=5`, font 16px (no iOS zoom), border `--muted`, radius 8, `maxLength` not set (so the over-limit state can show; the counter blocks saving).
- Under it, one line: counter `n / 2000` (14px, right) linked by `aria-describedby`; left: the save state. Button `Αποθήκευση` (`.btn`, 44px, full width at 360, auto at 768+).
- Loads with `GET /notes/:id`; 404 means an empty editor (not an error). Signed-in only.

## 5. States

| state     | Playlist/notes                                                                     | bookmarks and mistakes lists                                                                 |
| --------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| loading   | textarea disabled, `aria-busy`                                                     | 4 skeleton rows (`--card`, 64px), static under reduced motion                                |
| empty     | n/a (empty textarea)                                                               | `.notice` card: text, link `Δες ασκήσεις` to `/lysari` (`.btn`)                              |
| error     | `role="alert"` under textarea                                                      | `role="alert"` card, `Δοκίμασε ξανά` button reloads                                          |
| row error | n/a                                                                                | one row fails: `el.library.rowError` inside that row, rest still shown                       |
| disabled  | Save disabled while idle (no change), saving, or over limit                        | remove button disabled while its request runs                                                |
| success   | `role="status"` `Αποθηκεύτηκε` with check icon, `--ok`, clears when typing resumes | `role="status"` live region: `Αφαιρέθηκε από τις αποθηκευμένες: <title>`; the row is removed |

- Counter over 2000: counter text and textarea border `--err`, `role="alert"` message `el.library.noteTooLong` (with the excess count), Save disabled. Counter turns `--warn-fg` from 1900. Never colour alone: the message carries the text.
- Saving: button text `Αποθήκευση…`, `aria-busy`. Save failure: `role="alert"` `el.library.noteSaveError`, the text stays in the box.
- **Signed-out:** no API call is made. Pages show a `.notice` card: `el.library.signIn` and `Σύνδεση` (`.btn`) plus `Εγγραφή` (`.btn.secondary`), no skeleton. On the exercise page the note card shows the same prompt; the star button is hidden. Decide by `authClient.useSession()`; while it is loading, show skeletons only.
- Removal: optimistic. Remove the row, move focus to the next row's link (or, if none, the h1 with `tabindex=-1`). If DELETE fails, restore the row and show the row error.

## 6. Dark mode

Variables only: `--surface`, `--border`, `--card` (skeletons), `--muted`, `--accent`, `--accent-soft`, `--ok`, `--err`, `--warn-fg`, `--fg`. No hex, no shadows. Counter and messages at least 4.5:1 on `--surface` in both modes (T29 values).

## 7. Copy (add to `packages/i18n`)

| key                                            | Greek                                                                 |
| ---------------------------------------------- | --------------------------------------------------------------------- |
| `el.library.bookmarksTitle`                    | Αποθηκευμένες                                                         |
| `el.library.mistakesTitle`                     | Λάθη μου                                                              |
| `el.library.bookmarksIntro`                    | Οι ασκήσεις που κράτησες για αργότερα.                                |
| `el.library.mistakesIntro`                     | Ασκήσεις που έκανες λάθος. Φεύγουν από εδώ όταν τις λύσεις σωστά.     |
| `el.library.bookmarksEmpty`                    | Δεν έχεις αποθηκεύσει ασκήσεις ακόμα.                                 |
| `el.library.mistakesEmpty`                     | Κανένα λάθος. Συνέχισε έτσι!                                          |
| `el.library.browse`                            | Δες ασκήσεις                                                          |
| `el.library.signIn`                            | Συνδέσου για να δεις τις ασκήσεις και τις σημειώσεις σου.             |
| `el.library.loadError`                         | Δεν φόρτωσαν οι ασκήσεις. Δοκίμασε ξανά.                              |
| `el.library.retry`                             | Δοκίμασε ξανά                                                         |
| `el.library.more`                              | Δείξε περισσότερα                                                     |
| `el.library.unavailable`                       | Η άσκηση δεν είναι πια διαθέσιμη.                                     |
| `el.library.rowError`                          | Δεν έγινε η αλλαγή. Δοκίμασε ξανά.                                    |
| `el.library.bookmark` / `bookmarked`           | Αποθήκευση / Αποθηκεύτηκε (star toggle, `aria-pressed`)               |
| `el.library.removeLabel(title)`                | `Αφαίρεση από τις αποθηκευμένες: ${title}`                            |
| `el.library.removed(title)`                    | `Αφαιρέθηκε από τις αποθηκευμένες: ${title}`                          |
| `el.library.noteTitle`                         | Η σημείωσή μου                                                        |
| `el.library.noteLabel`                         | Σημείωση για αυτή την άσκηση                                          |
| `el.library.noteCount(n)`                      | `${n} / 2000`                                                         |
| `el.library.noteSave` / `noteSaving`           | Αποθήκευση / Αποθήκευση…                                              |
| `el.library.noteSaved`                         | Η σημείωση αποθηκεύτηκε.                                              |
| `el.library.noteTooLong(n)`                    | `Η σημείωση είναι ${n} χαρακτήρες πάνω από το όριο των 2000.`         |
| `el.library.noteSaveError`                     | Δεν αποθηκεύτηκε η σημείωση. Το κείμενό σου μένει εδώ, δοκίμασε ξανά. |
| Reuse `el.nav.*` and existing sign-in strings. |

## 8. Accessibility

- Landmarks per T29; the h1 is the page label; the list is a real `<ul>`. Each row has one link and, for bookmarks, one button: tab order link, remove, next row.
- Row button names include the title (`removeLabel`); the star toggle on the exercise page uses `aria-pressed` and `el.library.bookmark`, one stable name.
- Removal is announced through a single polite `role="status"` region that exists before the change; focus moves as in section 5, never lost to `body`.
- The textarea has a visible label; counter and error are linked by `aria-describedby`; the save message is `role="status"`, errors `role="alert"`. Ctrl/Cmd+Enter does not save (no hidden shortcuts).
- Focus ring 2px `--accent` (global). Touch targets 44px. Reduced motion: no skeleton animation.

## 9. Playwright test ids

`library-bookmarks`, `library-mistakes` (page roots); `library-row-<exerciseId>`; `library-remove-<exerciseId>`; `library-empty`; `library-signin`; `library-error`; `library-status` (live region); `bookmark-toggle`; `note-editor`, `note-input`, `note-count`, `note-save`, `note-status`, `note-error`. Specs: bookmark then list then remove; save note, reload, text present; wrong answer then listed, correct answer then gone; 2001 characters disables Save; signed-out makes no `/api/practice` request; 360x740 no horizontal scroll, light and dark.
