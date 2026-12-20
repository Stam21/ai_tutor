# S03-T15 Player shell and instant feedback (design brief)

Builds on S03-T29 section 4 (tokens, sticky bar) and S03-T14 (`ExerciseRenderer`). Page: `/lysari/askisi/[id]`.

## 1. Purpose and user

Greek student (15-18), mostly on a phone, evening/dark mode. Reads the statement, types an answer per sub-question, presses Έλεγχος, sees at once which parts are right. Anonymous users can check too (no login wall, nothing saved). Answer input widgets are S03-T16: this task only provides the slot.

## 2. Layout

Order everywhere: breadcrumb, h1, meta (existing) then Card Εκφώνηση, Card Η απάντησή σου, action bar, feedback.

- **360px:** one column, 16px side padding, no horizontal scroll. Statement card = `.exercise` in `--surface`, padding 16 (`--s4`). Answer card below, one field group per sub-question (`part` label `a)`, `b)`, slot below it, then its own feedback line). Check button in the sticky bar `bottom: 64px` (above the tab bar), full width, 48px high, `--surface` background, 1px `--border` top. Page gets `padding-bottom: 128px` so nothing hides behind it.
- **768px+:** two columns (statement left, `1fr`; answer card right, `24rem`, sticky `top: 80px`). The check button is inline at the end of the answer card, auto width, min 160px, not sticky.
- Feedback sits **inside each part's group, directly under its slot** (so it is next to what it judges), plus one summary line above the button when there is more than one part ("2 από 3 σωστά"). Feedback never shifts the button: the summary reserves no space until shown, and the bar stays fixed.
- Slot contract for T16: a part group is `<fieldset>` with `<legend>` = part label; the slot renders inside it; the feedback `<div id="fb-{part}">` follows it and the slot gets `aria-describedby="fb-{part}"`.

## 3. Components

Reuse: `ExerciseRenderer`, `Breadcrumb`, `.btn`, `.btn.secondary`, `.hint`, cards from T29. New (client, in `apps/web/app/lysari/askisi/[id]/`): `Player` (holds answers state, calls `/api/practice/check`, renders groups) and `PartFeedback`. The page stays a server component and passes the exercise and part list. Answers live in React state only, never cleared on error. Request body and response shape come from S03-T11; the page HTML and pre-check responses must not contain solutions (the player never fetches them).

## 4. States

**Check button**

- Idle: primary `.btn`, label `el.player.check`.
- Disabled when no part has a non-empty answer: `disabled`, 50% opacity (`--muted` text on `--card`), plus hint under it `el.player.needAnswer` (`.hint`, linked by `aria-describedby`). Native `disabled` is fine here since the reason is visible text.
- Checking: `disabled`, `aria-busy="true"`, label `el.player.checking`, answers stay visible but slot inputs get `readOnly` (not cleared). Only one request at a time.
- Retryable error (503 or network): button label returns to `el.player.check`; an alert box appears above the bar (`--err` 1px border, `--surface` fill, no red fill) with `el.player.retryLater` and a `.btn.secondary` `el.player.retry` (calls the same check with the same answers). The old feedback is cleared only on success.
- Rate limited/other 4xx: same box with `el.player.errorGeneric`, no retry button.

**Per-part feedback** (`PartFeedback`, text plus icon, never colour alone)

- Correct: `--ok` text, check icon, `el.player.correct`; 3px `--ok` left border.
- Incorrect: `--err` text and border, cross icon, `el.player.wrong`; no red fill.
- Unknown/pending (the grader cannot decide, e.g. free text awaiting review): `--muted` text, dot icon, `el.player.pending`; 3px `--border` left border.
- Grader unavailable for that part: `--warn-fg` on `--warn-bg`, `el.player.graderDown`; the answer is kept and the button stays enabled so the student can retry.
- Not answered (part left empty): no feedback shown for that part.
- After a new edit in a slot, that part's feedback is removed (stale result must not remain beside changed text).

**Page**

- Loading: the route has `loading.tsx` with three `--card` skeleton bars (h1, statement block 160px, answer block 120px); no spinner. The Έλεγχος button is not rendered until data is there.
- Not found: existing `notFound()` (non-numeric or unknown id) with the app's 404 page; back link to `/lysari`.
- Anonymous: identical to signed in; no banner, no redirect. A one-line `.hint` under the bar after the first result: `el.player.anonHint` ("Συνδέσου για να αποθηκεύεται η πρόοδός σου."), a link to the login page, not blocking.
- Success: all parts correct, summary becomes `el.player.allCorrect` in `--ok`.

## 5. Announcements (screen readers)

One live region only, to avoid double speech: a persistent `<div role="status" aria-live="polite" aria-atomic="true">` (visually hidden, rendered from first paint, filled after the result) containing the summary sentence ("2 από 3 σωστά" or `el.player.allCorrect`). The per-part feedback blocks are plain text, **no role**; they are read when focus lands on them. Errors use `role="alert"` (only the error box, only when it appears), and the status region is left empty in that case. Never put `role="alert"` on incorrect answers: a wrong answer is normal, not an error.

## 6. Keyboard flow

Tab order: statement links/scrollable math (T14, `tabindex=0`), each part slot in order, Έλεγχος, then the retry button if shown. Enter submits from single-line inputs (text, number) through the form `onSubmit`; Enter in a textarea inserts a newline (use the button). Wrap the answer card in `<form noValidate>` with the button as `type="submit"`. After a result, move focus to the summary heading wrapper (`tabindex="-1"` on the first feedback or the summary `<p>`), so the reader hears the result then continues with Tab; on a 360px screen use `scrollIntoView({block:'nearest'})`, respecting `prefers-reduced-motion` (no smooth). After an error, focus goes to the alert box. Focus ring: 2px `--accent`, 2px offset, on all controls.

## 7. Dark mode

Only variables: `--surface`, `--card`, `--border`, `--fg`, `--muted`, `--accent`, `--ok`, `--err`, `--warn-bg`, `--warn-fg`. No hard-coded colours. Check text of `--ok` and `--err` on `--surface` is at least 4.5:1 in both themes; icons use `currentColor`. The sticky bar uses `--surface` so content does not show through.

## 8. Copy (add under `el.player` in `packages/i18n`)

Keep existing: `statement`, `answer`, `check`, `checking`, `correct`, `wrong`.

| key                         | Greek                                                       |
| --------------------------- | ----------------------------------------------------------- |
| `el.player.needAnswer`      | Γράψε μια απάντηση για να ελέγξεις.                         |
| `el.player.pending`         | Δεν μπορώ να το κρίνω ακόμη.                                |
| `el.player.graderDown`      | Ο έλεγχος δεν είναι διαθέσιμος τώρα. Η απάντησή σου έμεινε. |
| `el.player.retryLater`      | Η υπηρεσία είναι απασχολημένη. Δοκίμασε ξανά σε λίγο.       |
| `el.player.retry`           | Δοκίμασε ξανά                                               |
| `el.player.errorGeneric`    | Κάτι πήγε στραβά. Έλεγξε την απάντησή σου.                  |
| `el.player.allCorrect`      | Όλα σωστά!                                                  |
| `el.player.score(n, total)` | `${n} από ${total} σωστά`                                   |
| `el.player.partLabel(l)`    | `Ερώτημα ${l}`                                              |
| `el.player.anonHint`        | Συνδέσου για να αποθηκεύεται η πρόοδός σου.                 |
| `el.player.loading`         | Φόρτωση άσκησης…                                            |

## 9. Playwright hooks (for the engineer)

`data-testid`: `part-{id}`, `feedback-{id}` (with `data-state="correct|incorrect|pending|unavailable"`), `check-btn`, `retry-btn`, `check-error`. Cover: per-part states, 503 keeps typed text and shows retry, no solution strings in HTML or in network responses before the first check.
