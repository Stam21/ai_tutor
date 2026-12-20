# S04-T35 Συνδρομή γονέα (/syndromi, ανά παιδί)

## 1. Purpose and user

A parent (adult) who pays for or cancels premium for each linked child. Same route and page shell as S04-T23 (`docs/design/S04-T23-syndromi.md`); this brief only adds the parent variant. The student variant is unchanged. Role is taken from the session user (`role === 'parent'`, same session read as T23). Student and signed-out states stay as in T23.

Data (via `/api/*`, same-origin):

- `GET /api/parent-link/children` returns the linked children (id, display name).
- `GET /api/billing/plan?studentId=` returns `{plan, validUntil, cancelAtPeriodEnd}` per child. Fetch one per child in parallel.
- `POST /api/billing/checkout` `{studentId}` returns `{url}`, then `window.location.assign(url)`.
- `POST /api/billing/cancel` `{studentId}` returns the plan shape with `cancelAtPeriodEnd: true`.
- Errors as T23: 503 `notConfigured`, anything else `error`. A parent is never shown ask-parent text.

## 2. Layout

Reuse the T23 shell: `max-width: 40rem` (44rem at 768px+), `margin-inline: auto`, `padding: var(--s4)`, `gap: var(--s4)`, `overflow-wrap: anywhere`.

360px, in order:

1. `<h1>` "Συνδρομή" (T23 `title`).
2. One `<section class="card" aria-labelledby="child-{id}" data-testid="child-plan">` per child, stacked, `gap: var(--s4)`. Inside, `gap: var(--s3)`:
   a. `<h2 id="child-{id}">` child name (20px bold, margin 0) with the plan badge on the same line, wrapping: "Δωρεάν" or "Premium" (14px, `--accent`, text not colour only).
   b. Status line (14px, `--muted`, `data-testid="plan-status"`, `tabIndex={-1}`): free, renews, or ends text.
   c. Action area: full-width button, `min-height: 48px`.
3. Footer `.hint` `stripeNote`.

The free/premium feature comparison is not repeated per child. Show it once, as T23 `.plan-compare`, between the `<h1>` and the sections (no current-plan badge there). It stacks at 360px.

768px and up: sections stay one per row (names and buttons stay readable). The comparison is 2 columns (T23). Buttons `width: auto; min-width: 200px`, left-aligned. Confirm buttons in a row. No fixed widths, so no horizontal scroll at 360px.

## 3. Components

Reuse the T23 components and CSS only: `.card`, `.btn`, `.btn.secondary`, `.btn:disabled`, `.hint`, `.hint.ok`, `.player-error`, `.plan-compare`. No new CSS class, no new dependency. Extract the T23 plan-action block (pay, cancel, confirm) into a `PlanActions` component that takes `{studentId?, plan, onChange}` if T23 has not already. The student view calls it without `studentId`. The only change is that the request body is `{studentId}` when set. Each child section holds its own state (pending, confirming, error), so one child's error or pending state never affects another.

## 4. States

Page level:

- Loading (children list): one `.card` `aria-busy="true"` with `.hint` `loading`. No sections yet.
- Children list fails: `.player-error role="alert"` `error` plus `.btn.secondary` `retry`.
- Empty (no children): `.card` with text `noChildren` and `<Link class="btn" href="/goneis/paidia" data-testid="no-children-link">` `linkChild`. No comparison, no sections.
- Not signed in: as T23.

Per-child section:

- Loading plan: `.hint` `loading` in the status slot, no action button.
- Free: status `statusFree`, primary `.btn` `payFor(name)` (`data-testid="pay-btn"`). Pending: `disabled`, label `paying`.
- Premium (renewing): status `statusRenews(date)`, `.btn.secondary` `cancel` (`cancel-btn`). It opens the inline confirm card (T23): text `cancelConfirmText(date)`, `cancel-confirm` and `cancel-back`, stacked gap `var(--s2)`. Pending: both disabled, confirm label `cancelling`.
- Cancelling done (`cancelAtPeriodEnd`): no button. The status is `.hint.ok` in `role="status"`: `statusEnds(date)`. Focus goes to this child's `plan-status`.
- Error (pay, cancel or plan load): `.player-error role="alert" data-testid="plan-error"` inside that section, with `retry`. A failed cancel leaves the confirm card open. 503 uses `notConfigured`.
- A pay button for one child never disables another child's.

## 5. Dark mode

Variables only: `--bg`, `--surface`, `--fg`, `--muted`, `--border`, `--accent`, `--ok`, `--err` (via `.player-error`), `--radius`, `--s2..--s5`. No hard-coded colours.

## 6. Copy (namespace `billing`; T23 keys are reused, new keys only below)

| Key                          | Greek                                  |
| ---------------------------- | -------------------------------------- |
| `el.billing.noChildren`      | Δεν έχεις συνδέσει κανένα παιδί ακόμα. |
| `el.billing.linkChild`       | Σύνδεση παιδιού                        |
| `el.billing.payFor(name)`    | Αναβάθμιση για {name}                  |
| `el.billing.cancelFor(name)` | Ακύρωση συνδρομής για {name}           |

Reused: `title`, `planFree`, `planPremium`, `statusFree`, `statusRenews`, `statusEnds`, `pay`/`paying` (button label falls back to `payFor`), `cancel`, `cancelConfirmText`, `cancelConfirm`, `cancelBack`, `cancelling`, `loading`, `retry`, `error`, `notConfigured`, `stripeNote`. `cancelFor` and `payFor` are the visible and accessible labels, so two children's buttons are distinguishable. Dates use `Intl.DateTimeFormat('el-GR', {dateStyle:'long'})`.

## 7. Accessibility

- One `<h1>`. Each child is a `<section>` named by its `<h2>` (the child name). The comparison cards keep the T23 `<h2>`s.
- Every button's accessible name includes the child name (`payFor`, `cancelFor`), so a screen reader list of buttons is unambiguous.
- Focus order follows the DOM: child 1 (name, action, confirm), then child 2. When a confirm card opens, focus goes to `cancel-back`. Back closes it and returns focus to that child's `cancel-btn`. After cancel success, focus goes to that child's `plan-status`.
- Status changes in `role="status"`. Errors in `role="alert"`, scoped to the child section.
- Buttons >=48px, native `disabled`, Enter and Space only. Plan and state are stated in text, not by colour alone. Contrast from existing tokens (>=4.5:1). `:focus-visible` is global. No animation.
- Test ids: `child-plan`, `plan-status`, `pay-btn`, `cancel-btn`, `cancel-confirm`, `cancel-back`, `plan-error`, `no-children-link`. Scope per child with `child-plan` filtered by name.
- Playwright specs, one per AC:
  1. Parent with two linked children: two `child-plan` sections, each with the child's name and plan badge.
  2. Free child: `page.route('**/api/billing/checkout')` capture the body equals `{studentId}`, fulfil `{url: <same-origin test URL>}`, click `pay-btn`, `toHaveURL(url)`.
  3. Premium child: click `cancel-btn`, `cancel-confirm`, request body equals `{studentId}`, `plan-status` shows the end date, `cancel-btn` gone.
  4. Parent with no children: empty state visible, `no-children-link` has `href="/goneis/paidia"`.
     Screenshots at 360px and 1024px, light and dark.
