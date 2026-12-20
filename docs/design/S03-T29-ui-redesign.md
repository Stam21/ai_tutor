# S03-T29 Professional UI redesign (shell, lysari browse; player and CMS as brief only)

Implement now: sections 2 (shell) and 3 (lysari browse), plus the tokens. Sections 4 (player) and 5 (CMS) are specs for later tasks. Do not build them here.

## 1. Purpose and user

Greek student, 15-18, mostly on a phone (360px), often studying in the evening (dark mode). They must find an exercise in at most 3 taps and always know where they are. CMS: the author/admin on desktop, sometimes on a phone.

Three most important visual changes versus today:

1. **A real app shell.** Today: one text link in a topbar. New: sticky header with brand and account control, a bottom tab bar at 360px, a top nav at 768px+, and a footer. The active section is always visible.
2. **Hierarchy and surfaces.** Today: grey `.card` on white, one type size. New: `--bg` page, `--surface` cards with a 1px `--border`, a type scale, accent used only for actions and the active state.
3. **Lysari browse as a navigator, not a form.** Today: two selects and an Apply button. New: subject cards, a chapter list that expands, exercise rows with difficulty and status, difficulty chips. No Apply button.

## 2. App shell

### Tokens (add to `globals.css`; keep the existing names, the CMS CSS uses them)

Light `:root` / dark `@media (prefers-color-scheme: dark)`:

| var                               | light   | dark    | use                           |
| --------------------------------- | ------- | ------- | ----------------------------- |
| `--bg`                            | #f8fafc | #0b1120 | page                          |
| `--surface` (new)                 | #ffffff | #111a2e | cards, header, tab bar        |
| `--card`                          | #eef2f7 | #1f2937 | quiet fill (chips, skeletons) |
| `--fg`                            | #0f172a | #e5e7eb | text                          |
| `--muted`                         | #475569 | #a3aebf | secondary text (above 7:1)    |
| `--border` (new)                  | #cbd5e1 | #334155 | card and header lines         |
| `--accent`                        | #1d4ed8 | #60a5fa | actions, active tab           |
| `--accent-fg`                     | #ffffff | #0b1120 | text on accent                |
| `--accent-soft` (new)             | #e0e7ff | #1e3a5f | active row, selected chip     |
| `--ok` (new)                      | #15803d | #4ade80 | solved                        |
| `--warn-bg`, `--warn-fg`, `--err` | keep    | keep    | notices, errors               |

Input borders stay `--muted` (3:1 for controls); cards use `--border`.
Other tokens: `--radius: 12px` (cards), `--radius-sm: 8px` (buttons, inputs); spacing `--s1..--s6` = 4/8/12/16/24/32px. Dark mode uses borders, no shadows.
Type scale (Noto Sans, kept): body 16px/1.5; small 14px (minimum size anywhere); h3 17px/600; h2 20px/600; h1 24px/700 (28px at 768+). Touch target at least 44px (`.btn`, tab, chip, row link). `main`: padding 16px at 360, 24px at 768+, max-width 64rem; the exercise text column is max 44rem.

### Layout at 360px

- Header (sticky top, 56px, `--surface`, bottom `--border`): brand left (18px bold, link to `/`), account control right.
- `main` gets `padding-bottom: calc(64px + env(safe-area-inset-bottom))` when the tab bar shows. The cookie bar sits above it (`bottom: 64px`).
- **Bottom tab bar** (signed-in only; fixed, 64px, `--surface`, top `--border`), 4 equal tabs, 24px icon over a 13px label: Αρχική `/`, Λυσάρι `/lysari`, Ο πίνακάς μου `/pinakas`, Μενού (button, opens a sheet: Όροι, Απόρρητο, Αποσύνδεση, and Διαχείριση for editors/admins only).
  - Why a bottom bar, not a hamburger: there are 4 primary destinations, it is in thumb reach, it needs one tap instead of two, and the active section stays visible. A hamburger would hide Λυσάρι, the main feature.
  - Active tab: `--accent` icon and label, `aria-current="page"`, 3px `--accent` bar on top. Inactive: `--muted`.
- **Signed-out:** no tab bar. Header right: `Σύνδεση` (`.btn.secondary`) and `Εγγραφή` (`.btn`), 44px high, gap 8px, each at most 96px wide; the brand truncates with ellipsis.
- Footer after the content: links Όροι Χρήσης and Πολιτική Απορρήτου (wrap), then the copyright line; 14px `--muted`.

### Layout at 768px and up

- Header 64px: brand, inline nav (Αρχική, Λυσάρι, Ο πίνακάς μου; 44px links; the active one has an `--accent-soft` fill and `aria-current`), account control on the right. Tab bar and Μενού button are hidden.
- Signed-in account control: button with a 32px initial circle (`--accent-soft`) and the first name; it opens a popover (Ο πίνακάς μου, Αποσύνδεση, Διαχείριση for editors). Signed-out: the same two buttons as at 360.
- shortcut: no sidebar at any width, add one only when there are more than 6 destinations.
- Home `/`: signed-out shows h1 (28px), tagline, `Εγγραφή` and `Σύνδεση`, then 3 feature cards (Λυσάρι active; the rest carry a `Σύνδεση`-free `Σύντομα` badge). Signed-in shows a `Συνέχισε στο Λυσάρι` card above the dashboard cards.
- No horizontal page scroll at any width.

### Components

Reuse `ProfileGate`, `CookieNotice`, `.btn`, `.badge`, `.notice`. New in `apps/web/app/`: `site-header.tsx` (client, `authClient.useSession()`), `tab-bar.tsx`, `account-menu.tsx`, `icons.tsx` (4 inline SVGs, `aria-hidden`, `currentColor`). No icon library. Render one `<nav>` and restyle it by media query (fixed bottom below 768px, inline in the header above); do not duplicate it.

### States

- Session loading: reserve a 96x44 skeleton (`--card`) in the header; no flash of signed-out buttons; tab bar hidden until resolved.
- Menu sheet: a native `<dialog>`, closes on Esc and on backdrop; focus returns to the Μενού button.
- Sign-out failure: `role="alert"` line in the sheet, `el.form.genericError`.

## 3. Lysari browse (implement)

### `/lysari`, subject cards

- h1 `Λυσάρι` and a one-line intro. `.grid`: 1 column at 360 (long Greek names need the width), 2 at 640+, 3 at 960+.
- Subject card (`--surface`, `--border`, radius 12, padding 16, min-height 88px, the whole card is one link): 40px icon tile (`--accent-soft`, first letter of the name), name (h3), `el.lysari.count(n)` in `--muted`, chevron. Hover (pointer only): border `--accent`.
- Empty: `.notice`. Loading (`loading.tsx`): 3 skeleton cards in `--card`, no animation under `prefers-reduced-motion`. Error: existing `error.tsx`, `role="alert"`, retry button.

### `/lysari/[subject]`

- Breadcrumb (existing), h1 subject name, count.
- **Chapter list** replaces the chapter select: a `<ul>` of native `<details><summary>`, no JS. Summary row 48px: title, chevron (rotates when open). The selected chapter (`?chapter=<id>`) is open; it contains the exercise rows. Closed chapters expand to a link row `Άνοιγμα κεφαλαίου …` to `?chapter=<id>`. shortcut: chapters navigate by link, not by in-place fetch; upgrade when the API returns exercises per chapter in one call.
- **Difficulty chips** replace the select: links `Όλες`, `1`..`5`, 44px high, radius 22px, `--card` fill; selected: `--accent-soft`, `--accent` text, `aria-current="true"`. At 360 the row scrolls inside its own container (`overflow-x:auto`), not the page. The label above is `el.lysari.difficulty`.
- **Exercise row** (`<li>` with one `<a>`, `--surface`, `--border`, radius 12, padding 12/16, min-height 64px): title (16px, 2 lines max), meta line (14px `--muted`, source), right side: difficulty as 5 dots (`--accent` filled; dots `aria-hidden`, text `el.lysari.difficultyOf(n)` visually hidden) and a status badge: `new` (no badge), `inProgress` (`--accent-soft`), `solved` (`--ok`, check icon plus text, never colour alone). shortcut: no badge until the attempts API exists.
- Pager: unchanged, `.btn.secondary` 44px, `Σελίδα n` between.
- Empty with filters: card with `el.lysari.empty` and `el.lysari.clearFilters` link.
- **768+:** two columns: chapter list in an 18rem left column (sticky `top: 80px`, every `<details>` rendered `open`, chevron hidden, selected chapter `--accent-soft`), exercises on the right.

## 4. Player shell (spec only, `/lysari/askisi/[id]`)

- 360: breadcrumb, h1, meta chips. Card **Εκφώνηση** (`.exercise`, `--surface`, padding 16). Card **Η απάντησή σου**: per-part fields (part letter label, inputs 44px, mcq as 48px radio rows). Sticky action bar at `bottom: 64px` (above the tab bar) with a full-width 48px `Έλεγχος`. Card **Λύση βήμα-βήμα**: locked steps and a `Εμφάνιση επόμενου βήματος` secondary button; each revealed step is an `<li>` with a 3px `--accent-soft` left border. Steps never auto-reveal.
- 768+: two columns, statement left, sticky answer card right; the check button is inline, not sticky.
- States: checking (disabled, `aria-busy`, `Έλεγχος…`); correct (`--ok` banner, check icon, `role="status"`); wrong (`--err` border and text, `role="alert"`, no red fill); network error (`role="alert"` and retry).

## 5. CMS (spec only; S02 behaviour is kept)

- List: header with `Νέα άσκηση` and `Εισαγωγή`. Filters (Μάθημα, Κατάσταση, Δυσκολία, ετικέτα) in a `<details>` `Φίλτρα` at 360, always open at 768+. Status chips with counts. Cards at 360, a table at 1024+ (title, subject, `.badge-*` status with text, difficulty, updated; the row is a link).
- Editor: keep S02-T11 tabs (360) and the two-column editor/preview (768+). Status badge in the page header. Preview = same `ExerciseRenderer` in a `--surface` card.
- Review panel: comments in a `--surface` card, own comments with an `--accent` left border. Sticky bar actions: Υποβολή / Δημοσίευση / Επιστροφή σε πρόχειρο; `Αρχειοθέτηση` last, `.btn.secondary` with `--err` text and inline confirm.
- `Διαχείριση` appears only for editor/admin; it is not a tab.

## 6. Dark mode and accessibility

- Variables only; no hex outside `:root`. Dark: `--border` separates, no shadows.
- Contrast: text 4.5:1, borders and focus rings 3:1; `--accent` on `--surface` is above 6:1 in both modes.
- Landmarks: `<header>`, `<nav aria-label>` (`el.nav.main`), `<main id="main">`, `<footer>`. The first focusable item is a skip link that shows on focus.
- Focus order: skip link, brand, nav, account, content, footer. The tab bar is last in the DOM (it is fixed visually). Focus ring 2px `--accent`, offset 2px, for all of `:focus-visible` (extend the `.cms` rule to global).
- `aria-current` on tabs, nav links and chips. Native `<details>` and `<dialog>`. Reduced motion: no chevron rotation or skeleton animation.
- Playwright: 360x740 and 1280x800, light and dark (`colorScheme`), assert `documentElement.scrollWidth <= clientWidth`.

## 7. Copy keys (add to `packages/i18n`; existing `el.nav.*` and `el.lysari.*` stay)

| key                                           | Greek                                          |
| --------------------------------------------- | ---------------------------------------------- |
| `el.nav.lysari`                               | Λυσάρι                                         |
| `el.nav.menu`                                 | Μενού                                          |
| `el.nav.main`                                 | Κύρια πλοήγηση                                 |
| `el.nav.account`                              | Λογαριασμός                                    |
| `el.nav.cms`                                  | Διαχείριση                                     |
| `el.nav.skip`                                 | Μετάβαση στο περιεχόμενο                       |
| `el.footer.copyright(year)`                   | `© ${year} Πανελλαδικές Prep`                  |
| `el.home.heroTitle`                           | Προετοιμασία για τις Πανελλαδικές, βήμα βήμα   |
| `el.home.continue`                            | Συνέχισε στο Λυσάρι                            |
| `el.lysari.intro`                             | Διάλεξε μάθημα και λύσε ασκήσεις ανά κεφάλαιο. |
| `el.lysari.chapters`                          | Κεφάλαια                                       |
| `el.lysari.openChapter(title)`                | `Άνοιγμα κεφαλαίου ${title}`                   |
| `el.lysari.statusInProgress` / `statusSolved` | Σε εξέλιξη / Λυμένη                            |
| `el.player.statement`                         | Εκφώνηση                                       |
| `el.player.answer`                            | Η απάντησή σου                                 |
| `el.player.check` / `checking`                | Έλεγχος / Έλεγχος…                             |
| `el.player.correct`                           | Σωστά!                                         |
| `el.player.wrong`                             | Όχι ακριβώς. Δοκίμασε ξανά.                    |
| `el.player.steps`                             | Λύση βήμα-βήμα                                 |
| `el.player.showStep`                          | Εμφάνιση επόμενου βήματος                      |
| `el.player.stepN(n)`                          | `Βήμα ${n}`                                    |
| `el.cms.tabAll`                               | Όλα                                            |
