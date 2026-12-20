# S04-T22 LimitReachedDialog (free-tier limit, exercise player)

## 1. Purpose and user

Greek student (15-18) on the free plan who hits the daily cap on Έλεγχος (`FREE_LIMIT_CHECKS`) or on a full model-answer reveal (`FREE_LIMIT_FULL_SOLUTIONS`). The dialog explains it calmly, says it resets tomorrow, offers `/syndromi`, and loses none of the typed answers.

No numbers: the 402 body is only `{code}`. By the time a 402 arrives the remaining count is 0 by definition, so the copy says "έφτασες το όριο για σήμερα" and "ξαναδοκιμάζεις αύριο". No exact limit is shown. This keeps the copy correct whatever `FREE_DAILY_*` is set to, and needs no API change. (Showing "20 ελέγχους" would need a new API field. Out of scope.)

## 2. Layout

Native `<dialog>` opened with `showModal()`. This is the house pattern (`tab-bar.tsx` `.sheet`). Do NOT reuse `.sheet`: globals.css:328 hides it at >=768px. Add a new class `.limit-dialog` in globals.css next to `.sheet`, with the same border, radius and surface tokens.

360px (bottom sheet):

- `width: 100%; max-width: none; margin: auto 0 0;` radius `var(--radius) var(--radius) 0 0`, padding `var(--s4)`, `max-height: 90dvh; overflow-y: auto`.
- Order, with `gap: var(--s3)`:
  1. `<h2>` title, 20px (global h2), margin 0.
  2. `<p>` body, 16px, `color: var(--fg)`, max 2-3 lines.
  3. `<p class="hint">` reset note, 14px, `color: var(--muted)`.
  4. Buttons stacked, full width, `min-height: 48px`, gap `var(--s2)`: primary `<Link class="btn" href="/syndromi">` first, then `<button class="btn secondary">` close.
- No horizontal scroll: `overflow-wrap: anywhere`, no fixed widths.

> =768px (centred card):

- `margin: auto; width: min(28rem, 100% - 2 * var(--s5)); border-radius: var(--radius);`
- Buttons in a row, `justify-content: flex-end`, `.btn { width: auto; min-width: 140px }`. Close button first, then the primary link.
- `::backdrop { background: rgb(0 0 0 / 0.5); }` (same as `.sheet`).

## 3. Components

- New `LimitReachedDialog({ kind, onClose })` in `apps/web/app/lysari/askisi/[id]/limit-dialog.tsx`. `kind` is `'checks' | 'solutions'`. It renders a `<dialog>` and calls `showModal()` in an effect on mount. The parent renders it only when `limit !== null`.
- Reuse `.btn`, `.btn.secondary`, `.hint`, `next/link`. No new dependency.
- Player integration (`player.tsx`), new state `const [limit, setLimit] = useState<null | 'checks' | 'solutions'>(null)`:
  - In `check()`, before the `r.ok` throw: `if (r.status === 402) { setLimit('checks'); return; }`. The `finally` still clears `busy`. Do not set `err`, and do not touch `vals`, `results` or `free`. Typed answers live in player state, so they survive. The dialog sits outside the `<fieldset>`s and nothing remounts them.
  - In `submitFree()`, on reveal `r.status === 402`: `setLimit('solutions')`. Set `failed: false`, `loading: false`, with no reveal. The attempt is already saved. Avoid a "retry" that would 402 again (shortcut: the reveal panel shows nothing for this part, so the student can't retry until tomorrow. Upgrade when reveal state gets a `limited` status).
  - Priority: check 402 beats solutions if both could occur (they can't in one click).
  - The code is read from the JSON body (`{code}`), and the status alone is enough. If the body is parseable and the code is `FREE_LIMIT_FULL_SOLUTIONS` on the check call, treat it as 'solutions'. Keep this simple: map by `code`, fall back to 'checks'.
- Closing: `onClose` sets `limit = null` and focuses `[data-testid=check-btn]` via `focusSoon` (player.tsx:46). Explicit focus is needed because Enter in an input may have opened the dialog from the input, and the native return would then go to the input.
- Wire the `dialog` `close` event (fires for Esc, the close button and backdrop click) to `onClose`. This is the single path.

## 4. States

- Default (open): as above, with focus on the primary link.
- Loading: none. The dialog opens only after the response.
- Empty: n/a.
- Error: n/a. Other statuses keep the existing `role="alert"` `.player-error` block. A 402 never shows it.
- Disabled: `check-btn` is `disabled` while `busy`. The dialog opens after `busy` clears.
- Success: closing returns to the form with answers and any earlier verdicts intact. The Έλεγχος button stays enabled and a second click shows the dialog again (no client-side caching of the limit).
- Anonymous users get 401 (existing 'login' error), not this dialog.
- `/syndromi` may not exist yet: the link is still rendered. Until T-subscription ships it gives a 404 (acceptable per task).

## 5. Dark mode

Only variables: `--surface` (bg), `--fg`, `--muted` (hint), `--border`, `--accent` and `--accent-fg` (primary `.btn`), `--radius`, `--s2..--s5`. Backdrop `rgb(0 0 0 / 0.5)` works on both themes. No hard-coded colours. Dark values apply automatically through `prefers-color-scheme`.

## 6. Copy (namespace `billing`, add `el.billing` to `packages/i18n`)

| Key                              | Greek                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------- |
| `el.billing.limitChecksTitle`    | Έφτασες το όριο ελέγχων                                                                     |
| `el.billing.limitChecksBody`     | Χρησιμοποίησες τους δωρεάν ελέγχους της ημέρας. Οι απαντήσεις σου έμειναν όπως τις έγραψες. |
| `el.billing.limitSolutionsTitle` | Έφτασες το όριο πλήρων λύσεων                                                               |
| `el.billing.limitSolutionsBody`  | Χρησιμοποίησες τις δωρεάν πλήρεις λύσεις της ημέρας. Η προσπάθειά σου αποθηκεύτηκε.         |
| `el.billing.limitReset`          | Θα έχεις ξανά δωρεάν χρήσεις από αύριο.                                                     |
| `el.billing.limitUpgrade`        | Δες τη συνδρομή                                                                             |
| `el.billing.limitClose`          | Κλείσιμο                                                                                    |

## 7. Accessibility

- `<dialog aria-labelledby={titleId} aria-describedby={bodyId}>`. `showModal()` gives the focus trap, inert background and Esc for free.
- Initial focus: the primary link (the first focusable element, set via `autoFocus` on the Link). Tab cycles link, close button. Shift+Tab reverses.
- Close: Esc, the close button, or backdrop click (`e.target === dialog`, as in tab-bar). All go through the `close` event, so focus returns to `check-btn` (Playwright AC). Following the link navigates away and needs no focus handling.
- Announce: a modal dialog with a title is announced by screen readers on open. No extra `aria-live`.
- Contrast: text on `--surface` uses `--fg` and `--muted`, which are both >=4.5:1 in the existing tokens. `.btn` uses `--accent` on `--accent-fg`. Focus ring is the global `:focus-visible` rule.
- Touch targets >=48px for the buttons. `prefers-reduced-motion`: no animation is added.
- Test ids for Playwright: `limit-dialog`, `limit-close`, `limit-upgrade`. For the AC test, set `FREE_DAILY_CHECKS=1`, check twice, assert the dialog is visible, press Esc, then assert the typed input value is unchanged and `check-btn` is focused.
