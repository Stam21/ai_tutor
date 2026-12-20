# S03-T19 Step-by-step reveal (design brief)

Extends the player of S03-T15 (`docs/design/S03-T15-player-shell.md`). Uses the reveal call of S03-T12: `POST /api/practice/reveal {attemptId, level}`, `level` = `hint | next_step | full`. Responses: next_step `{step, total, markdown}`; full `{steps:[{markdown}], modelAnswer?, rubric?}`; hint 200 body is not defined yet (assume `{markdown}`; only the 404 exists today).

## 1. Purpose and user

Greek student (15-18), on a phone, stuck on an exercise. Asks for help in small pieces, in a fixed order, and sees what has been used. No scoring copy.

## 2. Layout

Section `Βοήθεια` (`<section aria-labelledby>`) sits in the answer column directly **under the action bar content / above the feedback summary**. It is not in the sticky bar. Same position at all widths; 768px+ it is inside the 24rem answer card.

- **360px:** `<h2>` `el.reveal.title` (16px bold), then a row of three `.btn.secondary`, 48px high, 8px gap (`--s2`), `flex-wrap: wrap`; order Υπόδειξη, Επόμενο βήμα, Πλήρης λύση. Each `flex: 1 1 100%` (stacked, full width). The full-solution button is last and visually separated by 8px extra top margin (it ends the ladder). Below: the cost line (`.hint`), then the step list, with 16px between blocks. No horizontal scroll; formulas scroll inside their own box (T14).
- **768px+:** the three buttons sit in one row (`flex: 1 1 0`, min 7rem; the answer card is 24rem so text may wrap to 2 lines, min-height 48px).
- Step list: `<ol>` with no list marker; each `<li>` is a block: 12px padding, 1px `--border`, `--radius-sm`, `--card` fill, 8px between items, a small label (`el.reveal.stepLabel(n,total)`, 14px bold, `--muted`) then the content with `Rich` (math allowed, `overflow-wrap:anywhere`). Hint is the first block above the list with label `el.reveal.hintLabel`, same box style.

## 3. Components

Reuse `.btn.secondary`, `.hint`, `Rich`, the T15 alert box, the T16 reveal panel look (`--card`, 1px `--border`, 16px padding) for the full solution. New client component `RevealPanel` in `apps/web/app/lysari/askisi/[id]/`, receiving `attemptId` (null until an attempt exists). It owns the list of revealed items in state and never refetches what it has. No new CSS beyond the list block.

## 4. States

Per button: **idle** (enabled), **loading** (`aria-busy="true"`, `aria-disabled="true"`, label unchanged plus a 16px spinner glyph that is `aria-hidden`; one request at a time across all three buttons: the other two get `aria-disabled` while one is loading), **disabled** (see below), **done**.

- **No attempt yet** (`attemptId` null: anonymous, or no Έλεγχος yet): all three use `aria-disabled="true"` (not native `disabled`, so they stay focusable and the reason is read), 50% opacity, clicks do nothing and no request is sent. A `.hint` under the buttons, linked by `aria-describedby`: anonymous `el.reveal.needLogin` (link to login), signed in `el.reveal.needCheck`.
- **Hint** done: the button gets `aria-disabled`, mark `✓` prefix; the hint stays visible. Hint 404 (no hint): the hint button becomes done-like (`aria-disabled`), and a `.hint` line `el.reveal.noHint` shows in the hint slot (a normal message, not an alert, no red). Do not retry.
- **Next step** done: after each success, the new block is appended and the button label shows the count (`el.reveal.nextCount(n,total)`: "Επόμενο βήμα (2/4)"). When `step === total` the button is `aria-disabled` with label `el.reveal.allSteps`.
- **Full solution**: on success all steps replace the list (in order, steps already shown keep their position and are not announced again), then the model answer and rubric block (T16 panel style, only if present). All three buttons become `aria-disabled`. Full is allowed at any time, even before Υπόδειξη or steps. Order is only a suggestion; the buttons are not locked behind each other, except that the server refuses a skipped step.
- **Cost signal** (`.hint`, `--muted`, always visible once an attempt exists, and above the buttons before any use): `el.reveal.used(h, s)` = "Χρησιμοποιήθηκαν: 1 υπόδειξη, 2 βήματα". After full: `el.reveal.usedFull`. Neutral text, no points, no warning colour. A one-time line before the first click: `el.reveal.recorded` ("Η βοήθεια καταγράφεται στην προσπάθειά σου."). The same counts are what T20 sends with the attempt; take them from `RevealPanel` state, not from a second source.
- **Errors** (box above the buttons, `role="alert"`, `--err` 1px border, `--surface` fill, T15 style; the success status stays empty then; revealed content stays; the button returns to idle):
  - 409 all steps already shown: not an error box, mark next-step as done (`allSteps`).
  - 409 other (skip or concurrent): `el.reveal.errConflict`; the button stays usable (retry by pressing again).
  - 403: `el.reveal.errForbidden`, no retry; buttons `aria-disabled`.
  - 404 on `next_step`/`full` (solution not found): `el.reveal.errNotFound`.
  - 404 on `hint`: see above (`noHint`, not an alert).
  - network/5xx: `el.reveal.errNetwork` plus `.btn.secondary` `el.reveal.retry` that repeats the same level. A request that failed is never counted as used.
- Each click sends exactly one request; a double click while loading is ignored (T19 AC network check).

## 5. Dark mode

Variables only: `--surface`, `--card`, `--border`, `--fg`, `--muted`, `--accent`, `--err`. No hard-coded colours. Text 4.5:1, `--muted` hints stay at least 4.5:1 on `--card` in both themes. Disabled is shown by opacity plus the `✓`/text reason, never colour alone. Icons `currentColor`.

## 6. Copy (add under `el.reveal`)

| key                               | Greek                                                               |
| --------------------------------- | ------------------------------------------------------------------- |
| `el.reveal.title`                 | Βοήθεια                                                             |
| `el.reveal.hint`                  | Υπόδειξη                                                            |
| `el.reveal.nextStep`              | Επόμενο βήμα                                                        |
| `el.reveal.full`                  | Πλήρης λύση                                                         |
| `el.reveal.hintLabel`             | Υπόδειξη                                                            |
| `el.reveal.stepLabel(n,total)`    | `Βήμα ${n} από ${total}`                                            |
| `el.reveal.nextCount(n,total)`    | `Επόμενο βήμα (${n}/${total})`                                      |
| `el.reveal.allSteps`              | Έχεις δει όλα τα βήματα                                             |
| `el.reveal.noHint`                | Αυτή η άσκηση δεν έχει υπόδειξη.                                    |
| `el.reveal.needCheck`             | Πάτα πρώτα Έλεγχος για να ζητήσεις βοήθεια.                         |
| `el.reveal.needLogin`             | Συνδέσου για να ζητήσεις βοήθεια.                                   |
| `el.reveal.used(h,s)`             | `Χρησιμοποιήθηκαν: ${h} υπόδειξη, ${s} βήματα` (plural by function) |
| `el.reveal.usedFull`              | Είδες την πλήρη λύση.                                               |
| `el.reveal.recorded`              | Η βοήθεια καταγράφεται στην προσπάθειά σου.                         |
| `el.reveal.announceStep(n,total)` | `Βήμα ${n} από ${total} εμφανίστηκε.`                               |
| `el.reveal.announceFull`          | Εμφανίστηκε η πλήρης λύση.                                          |
| `el.reveal.errConflict`           | Τα βήματα εμφανίζονται με τη σειρά. Δοκίμασε ξανά.                  |
| `el.reveal.errForbidden`          | Αυτή η προσπάθεια δεν είναι δική σου.                               |
| `el.reveal.errNotFound`           | Δεν βρέθηκε λύση για αυτή την άσκηση.                               |
| `el.reveal.errNetwork`            | Δεν φορτώθηκε. Έλεγξε τη σύνδεσή σου.                               |
| `el.reveal.retry`                 | Δοκίμασε ξανά                                                       |

## 7. Accessibility

- Buttons are real `<button type="button">` (not submit; they must not trigger the check form). Use `aria-disabled` so focus is kept and `aria-describedby` reads the reason.
- **Focus stays on the pressed button** after success or error; focus is never moved into the new block. Tab order: answer slots, Έλεγχος, Υπόδειξη, Επόμενο βήμα, Πλήρης λύση, then the step list (plain text, only KaTeX scroll regions are tab stops), then retry in the alert box if shown.
- One persistent `<div role="status" aria-live="polite" aria-atomic="true">` (visually hidden, rendered from first paint, inside the section, separate from the T15 result status). After each success its text is set to `announceStep`/`announceFull`, or for the hint the hint text; the step content is not duplicated in the live region, and an old block is never re-announced. Errors use `role="alert"` only.
- Buttons are 48px high, 8px gap, focus ring 2px `--accent` with 2px offset. 200% zoom: no horizontal scroll. `prefers-reduced-motion`: no animation on appearing blocks.

## 8. Playwright test ids

`reveal-section`, `reveal-hint-btn`, `reveal-next-btn`, `reveal-full-btn`, `reveal-used` (cost line), `reveal-hint` (hint block or `reveal-nohint`), `reveal-step-{n}`, `reveal-full-solution`, `reveal-status`, `reveal-error` (`data-code="409|403|404|network"`), `reveal-retry`.
Tests: signed in, after Έλεγχος, click hint (route stub: 200 and a separate 404 case showing `reveal-nohint` with no alert), next step twice (`reveal-step-1`, `reveal-step-2` in order), full (all steps, `reveal-used` updated); count of `POST /api/practice/reveal` equals the number of clicks (a double click sends one); before an attempt exists the buttons have `aria-disabled` and send nothing; 409, 403 and network show `reveal-error` and keep the existing blocks; focus is still on the clicked button.
