# S04-T20 /katataxi: weekly leaderboard and badges

## 1. Purpose and user

Greek student (15-18), signed in. Sees where they stand this week among classmates (pseudonymous) and which badges they have. No real names anywhere. Signed-out visitors go to `/syndesi` (same `useSession` + `router.replace` pattern as `/pinakas`).

## 2. Layout

File: `apps/web/app/katataxi/page.tsx` (client, fetches `/api/progress/leaderboard` and `/api/progress/me` in parallel). Content width: same as other pages, `max-width: 44rem` (`.tree-wrap` style), no horizontal scroll at 360px.

Order, top to bottom (360px and up, same order on desktop):

1. `<h1>` "Κατάταξη".
2. `<p class="hint">` week note: "Η κατάταξη αφορά αυτή την εβδομάδα (από Δευτέρα)."
3. Own summary card (`.card`): "Η θέση σου: #N" and "M XP". Shown if the API returns `own`.
4. `<h2>` "Κορυφαίοι 50 της τάξης σου", then `<ol class="rank-list">`.
5. `<h2>` "Παράσημα", then `<ul class="badge-grid">`.

Rank list row (`li.rank-row`): CSS grid `grid-template-columns: 40px 1fr auto; gap: var(--s3); min-height: 48px; padding: 0 var(--s4); background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius)`. Gap between rows `var(--s2)`.

- Col 1: rank number `#N`, tabular-nums, bold.
- Col 2: label ("Μαθητής #xxxx"), `overflow-wrap: anywhere`.
- Col 3: "N XP", `color: var(--muted)`.
  Own row (`li.rank-row.me`): `background: var(--accent-soft); border: 2px solid var(--accent)`, plus a text marker `<span class="badge badge-published">Εσύ</span>` after the label (reuse the `.badge` class). Also `aria-current="true"` on the `li`. Text marker plus border width, so not colour-only.
  Own row inside the top 50: only highlight, no duplicate row.
  Own row outside the top 50 (rank > 50): after row 50 add a gap item `<li class="rank-gap" aria-hidden="true">⋯</li>` (centered, `color: var(--muted)`, min-height 24px), then the own row (highlighted, same markup). A `.sr` text before the gap: "Η θέση σου είναι εκτός των 50 πρώτων" (visible text version is also in the summary card: key `outside`).

Badges (`ul.badge-grid`): `display: grid; grid-template-columns: 1fr; gap: var(--s2)` at 360px; `repeat(3, 1fr)` at 768px+. Each `li.badge-card` is a `.card` with: icon (24px, svg from `icons.tsx`: add `TrophyIcon` for the nav and badge icons `AwardIcon` (earned, filled) and `LockIcon` (locked, outline), same stroke style as existing icons), title (strong), requirement line (`small`), and a state line.

- Earned: `AwardIcon` in `var(--accent)`, state text "Κερδισμένο" with `var(--ok)` text, solid 2px `var(--accent)` border.
- Locked: `LockIcon` in `var(--muted)`, state text "Κλειδωμένο", dashed 1px `var(--border)` border, `color: var(--muted)` (no opacity reduction, contrast must stay at least 4.5:1).
  State is always text plus icon shape plus border style, never colour only.

Desktop (768px+): same single column, centered, `max-width: 44rem`; badge grid 3 columns.

## 3. Components

Reuse: `.card`, `.badge`, `.hint`, `.notice`, `.error`, `.skeleton-card`, `.chip`, `.btn`, CSS vars `--s*`. New small CSS in `globals.css`: `.rank-list`, `.rank-row`, `.rank-row.me`, `.rank-gap`, `.badge-grid`, `.badge-card`. New icons in `icons.tsx`: `TrophyIcon`, `AwardIcon`, `LockIcon`.
Nav entry: add `{ href: '/katataxi', label: el.nav.leaderboard, Icon: TrophyIcon }` to `ITEMS` in `tab-bar.tsx` after dashboard, signed-in only (`ITEMS.slice(0,2)` still holds for signed out). That gives 4 tabs plus Μενού, about 72px each at 360px, labels 13px fit ("Κατάταξη" is 8 chars). Also add a `.chip` link on `/pinakas` is NOT needed.

## 4. States

- Loading: 5 `.skeleton-card` (min-height 48px) in place of the list, 3 for badges; container `aria-busy="true"`.
- Empty (new week, no entries and no own): `<p class="notice">` "Δεν υπάρχει ακόμα κατάταξη αυτή την εβδομάδα. Λύσε μια άσκηση για να μπεις!" with `.btn` link to `/lysari` ("Πήγαινε στις ασκήσεις"). Badges still render.
- Own has no XP this week but others do: summary card says "Δεν έχεις ακόμα XP αυτή την εβδομάδα." and no own row.
- No school class (API returns no leaderboard / empty with no class): show `.notice` "Δεν έχεις ακόμα τάξη, οπότε δεν υπάρχει κατάταξη. Συμπλήρωσε το προφίλ σου." with link to `/sinexeia-profilou`. Badges still render. (Engineer: treat a 4xx/empty-class response from the leaderboard this way; if the API gives it as an ordinary empty list, the empty state above applies.)
- Error: `<p role="alert" class="error">` "Δεν φορτώθηκε η κατάταξη. Δοκίμασε ξανά." plus `.btn secondary` "Δοκίμασε ξανά" which refetches. The leaderboard and badge sections fail independently (badge error key `badgesError`).
- Disabled/success: none (read-only page). Retry button is disabled while refetching.
- Ties: show the API rank as given.

## 5. Dark mode

Only variables: `--surface`, `--border`, `--accent`, `--accent-soft`, `--accent-fg`, `--fg`, `--muted`, `--ok`, `--card`, `--err`. No hex values. Own row `--accent-soft` on `--fg` text: contrast above 4.5:1 in both themes (existing tokens used the same way in `.chapters li.sel`).

## 6. Copy (namespace `gamification` in `packages/i18n`, nav key under `nav`)

| Key                                                   | Greek                                                                       |
| ----------------------------------------------------- | --------------------------------------------------------------------------- |
| `el.nav.leaderboard`                                  | Κατάταξη                                                                    |
| `el.gamification.title`                               | Κατάταξη                                                                    |
| `el.gamification.weekNote`                            | Η κατάταξη αφορά αυτή την εβδομάδα (από Δευτέρα).                           |
| `el.gamification.topTitle`                            | Κορυφαίοι 50 της τάξης σου                                                  |
| `el.gamification.yourRank(n)`                         | Η θέση σου: #{n}                                                            |
| `el.gamification.xp(n)`                               | {n} XP                                                                      |
| `el.gamification.you`                                 | Εσύ                                                                         |
| `el.gamification.outside`                             | Η θέση σου είναι εκτός των 50 πρώτων.                                       |
| `el.gamification.noXp`                                | Δεν έχεις ακόμα XP αυτή την εβδομάδα.                                       |
| `el.gamification.empty`                               | Δεν υπάρχει ακόμα κατάταξη αυτή την εβδομάδα. Λύσε μια άσκηση για να μπεις! |
| `el.gamification.goExercises`                         | Πήγαινε στις ασκήσεις                                                       |
| `el.gamification.noClass`                             | Δεν έχεις ακόμα τάξη, οπότε δεν υπάρχει κατάταξη. Συμπλήρωσε το προφίλ σου. |
| `el.gamification.error`                               | Δεν φορτώθηκε η κατάταξη. Δοκίμασε ξανά.                                    |
| `el.gamification.retry`                               | Δοκίμασε ξανά                                                               |
| `el.gamification.badgesTitle`                         | Παράσημα                                                                    |
| `el.gamification.badgesError`                         | Δεν φορτώθηκαν τα παράσημα. Δοκίμασε ξανά.                                  |
| `el.gamification.earned`                              | Κερδισμένο                                                                  |
| `el.gamification.locked`                              | Κλειδωμένο                                                                  |
| `el.gamification.badge.first_exercise.name` / `.desc` | Πρώτη άσκηση / Ολοκλήρωσε την πρώτη σου άσκηση.                             |
| `el.gamification.badge.streak_7.name` / `.desc`       | 7 μέρες στη σειρά / Διάβασε 7 μέρες συνεχόμενα.                             |
| `el.gamification.badge.correct_100.name` / `.desc`    | 100 σωστές / Απάντησε σωστά 100 φορές.                                      |

## 7. Accessibility

- Landmarks: one `<h1>`, `<h2>` per section; rank list is a real `<ol>` (screen reader announces position), badges a `<ul>`.
- Each rank row reads as text: "#3 Μαθητής #a1b2 120 XP"; own row additionally reads "Εσύ". `.rank-gap` is `aria-hidden`, with the `.sr` sentence conveying it.
- Badge state is text ("Κερδισμένο"/"Κλειδωμένο") inside the card, icons `aria-hidden="true"`. This is the axe + text check target.
- Focus: nothing interactive except the retry button and the CTA link; tab order follows DOM order. Min target 44px. Visible focus uses the global outline.
- Error uses `role="alert"`; loading uses `aria-busy`.
- Contrast at least 4.5:1 for all text, including locked badges (use `--muted`, never `opacity`).
- Test hooks: `data-testid="rank-row"`, `data-own="true"` on own row, `data-testid="badge"` with `data-earned="true|false"`.
