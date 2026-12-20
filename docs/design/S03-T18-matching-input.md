# S03-T18 Matching input (design brief)

Fills the T15 slot (`docs/design/S03-T15-player-shell.md`) and follows the T16 conventions (`docs/design/S03-T16-answer-inputs.md`): part `<fieldset>`/`<legend>`, `aria-describedby="fb-{part}"`, 48px targets, 16px text, edit clears feedback, `readOnly`/`disabled` while checking. Acceptance (exact): (1) mouse drag matches an item to a target and submits the mapping (Playwright); (2) the same matching is completed with the keyboard only (Playwright).

## 0. BLOCKER: the public response has no items

`publicInputs` (`apps/api/src/content/public.ts`) returns only `{ kind: "matching" }` for matching. The spec holds `left: string[]`, `right: string[]` and `pairs` (the key). The UI cannot render without the lists.

- **Backend field needed:** in `publicInputs`, add a branch `a.kind === 'matching' ? { kind: a.kind, left: a.left, right: a.right }`. **Never** send `pairs` (it is the answer key).
- Order leak: authored `right` may be in key order (`right[i]` matches `left[i]`). The client therefore shows `right` in a stable shuffled order (seeded by the part ref, done after mount to avoid hydration mismatch) but keeps the **authored index** on each option. Without this the key leaks.
- **Payload** (`answerPayload`, `answer-payload.ts`): `{ type: "matching", pairs: [leftIdx, rightIdx][] }` with authored indices, ints >= 0, `min(1)`. Send pairs sorted by `leftIdx`. Empty = no answer (check button stays disabled). Partial pairing is allowed and is sent as is.
- Assumption to confirm: one-to-one (a right option is used at most once; `right` may hold extra distractors). Assigning a used option moves it.

## 1. Purpose and user

Greek student (15-18), phone first, often dark mode. Matches each left item to one right option.

## 2. Layout

Inside the part fieldset, one group `role="group"` is not needed; the fieldset is the group. Order: `.hint` `el.match.hint`, the two columns, the unpair row.

- **360px:** two columns, `grid-template-columns: repeat(2, minmax(0, 1fr))`, 8px gap (`--s2`), no horizontal scroll. Column headings (`el.match.leftHead`, `el.match.rightHead`, 14px bold, `--muted`). Each item is a button, min-height 48px, 12px padding, 16px text, `overflow-wrap:anywhere`, `Rich` for math (T14). Items grow in height; rows of the two columns are independent (no row alignment).
- **768px+:** the T15 answer card is 24rem, so the layout is identical (two columns). No wider variant.
- No connector lines (they break when items wrap). A pair is shown by a **badge**: left items are numbered `1, 2, 3` (leading 24px circle), right options are lettered `α, β, γ`. A paired left item shows a second line `el.match.pairedWith(β)` ("↔ β"); a paired right option shows its left number as a suffix badge. Text, not colour, carries the pairing.
- Right column is the option bank. A used option stays in place with its badge, 100% opacity, so the layout never jumps.

## 3. Selection model

One model for mouse, touch and keyboard (tap/Enter, two steps), plus drag as a shortcut.

- Click/tap/Enter/Space on a **left item** selects it (`aria-pressed="true"`, 2px `--accent` border, filled marker). Then click an **option**: the pair is made (replacing that item's old pair and any old owner of the option). The selection clears and focus returns to the left item.
- Reverse order works too: select an option, then a left item.
- Click the selected item again, or press Escape: deselect.
- Paired left item selected, then the same option again: unpairs. Also a `.btn.secondary` small button inside each paired left item, `el.match.unpair` ("Αφαίρεση"), 48px wide hit area, `aria-label` `el.match.unpairItem(n)`; Delete/Backspace on a focused paired left item does the same.
- **Keyboard:** all items are real `<button>`s in Tab order (left column, then right column). Optional arrows: ArrowUp/Down move focus within a column (roving tabindex per column). No other mode is needed; Tab, Enter, Esc, Delete only.
- **Drag (pointer and touch):** Pointer Events on the right options only (a 6-dot handle at the option's left, `touch-action:none` on the handle, so the page still scrolls on the rest of the card). Start after 6px move. The dragged option follows the pointer as a floating clone (`--card` fill, `--accent` border, shadow from `--border`); the left item under it gets a dashed `--accent` outline (drop target). Release on a left item: pair. Release elsewhere: cancel, nothing changes. Drag never replaces the tap model; it only calls the same `setPair(left, right)`. `prefers-reduced-motion`: no snap animation.

## 4. States

| state                                                                              | look                                                                            |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| unpaired                                                                           | `--border` 1px, `--card`, no badge line                                         |
| selected                                                                           | 2px `--accent` + marker, `aria-pressed`                                         |
| paired                                                                             | left shows "↔ β"; right shows its number; 1px `--border`                        |
| dragging                                                                           | clone + dashed outline on target; origin option 50% opacity                     |
| checking                                                                           | all buttons `disabled` + `aria-disabled`, 50% opacity; drag off. Pairs are kept |
| correct / incorrect                                                                | see 5                                                                           |
| error                                                                              | T15 `role="alert"` box; pairs kept                                              |
| empty (no pairs)                                                                   | Έλεγχος disabled with T15 `needAnswer`                                          |
| Loading is the T15 skeleton. Anonymous: same as T16 (check shows the login error). |

## 5. Feedback after check

Per-pair marking is not available: the T11 check response gives one verdict per part and the client does not hold the key. So (same as T16) the group gets the 3px left border and the T15 `PartFeedback` line (`el.player.correct` / `el.player.wrong`), **not** per-pair colours. If S03-T11 later returns `pairResults: boolean[]` per left index, add: a check/cross icon and `el.match.pairOk(n)` / `el.match.pairBad(n)` text in each left item (`--ok`/`--err`, never colour alone). That is out of scope here; do not invent the field now. Summary "n από m σωστά" stays the T15 `el.player.score` line. Editing any pair clears the feedback (T15).

## 6. Dark mode

Only `--surface`, `--card`, `--border`, `--fg`, `--muted`, `--accent`, `--ok`, `--err`. Badges: `--accent` border with `--fg` text on `--card` (4.5:1 both themes). Marker and handle use `currentColor`. Drop outline `--accent` against `--surface` at least 3:1. No hard-coded colours; `color-scheme: light dark`.

## 7. Screen-reader announcements

One polite live region owned by the matching input (`role="status"`, visually hidden, `aria-atomic="true"`), separate from the T15 result status. Messages replace each other:

- Selecting: `el.match.selected(label)` ("Επιλέχθηκε: 1").
- Pair made: `el.match.paired(n, letter)` ("Το 1 ταιριάστηκε με το β").
- Unpair: `el.match.unpaired(n)` ("Το 1 αποσυνδέθηκε").
- Option moved from another item: pair message, then `el.match.unpaired(old)`.
  Item accessible name: `Rich` text plus, when paired, `aria-describedby` to its "↔ β" line ("1: <text>, ταιριάζει με β"). Right options: "β: <text>, ταιριάζει με 1" or "β: <text>, ελεύθερο" (`el.match.free`). Drag has no announcement; the SR user uses the buttons, and the live region reports the result of a drag too.

## 8. Components

Reuse: `.btn.secondary`, `.hint`, `Rich`, T15 `PartFeedback` and slot contract. New (client): `MatchingInput` in `apps/web/app/lysari/askisi/[id]/`. No drag library: Pointer Events are enough for two columns (`// shortcut: no auto-scroll while dragging near the screen edge, upgrade if long lists need it`).

## 9. Copy (add under `el.match`)

| key                                                                                                                                  | Greek                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `el.match.hint`                                                                                                                      | Διάλεξε ένα στοιχείο και μετά την επιλογή του. Ή σύρε μια επιλογή πάνω στο στοιχείο. |
| `el.match.leftHead`                                                                                                                  | Στοιχεία                                                                             |
| `el.match.rightHead`                                                                                                                 | Επιλογές                                                                             |
| `el.match.pairedWith(l)`                                                                                                             | `↔ ${l}`                                                                             |
| `el.match.free`                                                                                                                      | ελεύθερο                                                                             |
| `el.match.unpair`                                                                                                                    | Αφαίρεση                                                                             |
| `el.match.unpairItem(n)`                                                                                                             | `Αφαίρεση ταιριάσματος του ${n}`                                                     |
| `el.match.selected(l)`                                                                                                               | `Επιλέχθηκε: ${l}`                                                                   |
| `el.match.paired(n, l)`                                                                                                              | `Το ${n} ταιριάστηκε με το ${l}`                                                     |
| `el.match.unpaired(n)`                                                                                                               | `Το ${n} αποσυνδέθηκε`                                                               |
| `el.match.dragHandle`                                                                                                                | Σύρε την επιλογή                                                                     |
| Reserved only if T11 adds per-pair results: `el.match.pairOk(n)` "Το ${n} είναι σωστό", `el.match.pairBad(n)` "Το ${n} είναι λάθος". |

## 10. Accessibility

Fieldset legend names the group; `.hint` linked by `aria-describedby` with `fb-{part}` (space-separated). Tab order: left items, right options, then Έλεγχος. Focus ring 2px `--accent`, offset 2px. After a pair, focus returns to the left item; after unpair, it stays on the button. Touch targets 48px; handle at least 44x44. Check 200% zoom at 360px with no horizontal scroll. Pairing is available without a pointer; drag is never required.

## 11. Playwright test ids

`match-{part}`, `match-left-{part}-{i}`, `match-right-{part}-{j}` (i, j = authored indices, not display order), `match-pair-{part}-{i}` (the "↔" text, absent when unpaired), `match-unpair-{part}-{i}`, `match-live-{part}`; plus T15 `check-btn`, `feedback-{part}`.
Tests: (1) drag `match-right-{part}-{j}` onto `match-left-{part}-{i}` with `page.mouse`, expect `match-pair-{part}-{i}` text, press `check-btn`, assert the request body `pairs` equals the full mapping with authored indices, expect `feedback` correct. (2) Same mapping with keyboard only (Tab, Enter on left, Tab, Enter on option; no mouse calls), same assertions; Escape deselects; Delete unpairs. (3) The page HTML and the public response contain no `pairs` key.
