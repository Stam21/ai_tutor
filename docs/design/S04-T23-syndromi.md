# S04-T23 Σελίδα συνδρομής (/syndromi)

## 1. Purpose and user

Greek student (15-18, some 18+) who wants to compare free vs premium, see the current plan, pay (18+) or cancel. Under 18 the student cannot pay or cancel (architecture §6): the page tells them to ask a parent. No parent section.

Data (all via the `/api/*` proxy, `credentials` same-origin):

- `GET /api/billing/plan` returns `{plan:'free'|'premium', validUntil: ISO|null, cancelAtPeriodEnd: boolean}`. 401 means not signed in.
- `POST /api/billing/checkout` returns `{url}`. Errors: `403 MINOR_CANNOT_PAY`, `503 BILLING_NOT_CONFIGURED`, `502 STRIPE_ERROR`.
- `POST /api/billing/cancel` returns the same shape as plan (with `cancelAtPeriodEnd: true`). Errors: `403 MINOR_CANNOT_CANCEL`, `404 NO_ACTIVE_SUBSCRIPTION`, `502`, `503`.
- Age: the plan response has no age. Read `user.birthDate` from the better-auth session (`/api/auth/get-session`, `birthDate` is an additionalField). Age is computed in the browser as whole years at today's date. No birthDate counts as under 18. This only picks the UI. The API is the real gate: a 403 `MINOR_*` always shows the parent message too.

## 2. Layout

Client page `apps/web/app/syndromi/page.tsx` (server wrapper) + `syndromi-view.tsx` (client). Single column, `max-width: 40rem; margin-inline: auto; padding: var(--s4)`, `gap: var(--s4)`, `overflow-wrap: anywhere`. Same page shell as other pages (look at `/progress`).

360px, in order:

1. `<h1>` title, margin 0.
2. Current-plan card (`.card`, `data-testid="plan-card"`): label "Το πλάνο σου" (`.hint`), plan name 20px bold, then one line of status (14px, `--muted`): renewal or end date.
3. Comparison: two stacked `.card`s, Δωρεάν then Premium, each with `<h2>` and a `<ul>` (no bullets, `gap: var(--s2)`, 16px, check mark text "✓" is not used, plain lines). The card of the current plan gets `border-color: var(--accent)` and a badge "Τρέχον" (14px, `--accent`).
4. Action area (`data-testid="plan-action"`), full width buttons `min-height: 48px`:
   - free, 18+: primary `.btn` "Αναβάθμιση" (`pay-btn`).
   - free, under 18: `<p class="hint" data-testid="ask-parent">` "Ζήτα από τον γονέα σου" text, no button.
   - premium, 18+, not cancelled: `.btn.secondary` "Ακύρωση συνδρομής" (`cancel-btn`). It opens an inline confirm (no dialog): a `.card` with text, then `.btn` danger-less "Ναι, ακύρωση" (`cancel-confirm`) and `.btn.secondary` "Όχι, κράτα τη" (`cancel-back`), stacked, gap `var(--s2)`.
   - premium, under 18: ask-parent text, no cancel button.
   - premium, already cancelled: no button, the status line shows the end date.
5. Footer `.hint`: payments handled by Stripe (`stripeNote`).

768px and up: container `max-width: 44rem`. The two comparison cards sit in a 2-column grid (`grid-template-columns: 1fr 1fr; gap: var(--s4)`). Buttons `width: auto; min-width: 200px`, left-aligned. Confirm buttons in a row. Nothing has a fixed width, so no horizontal scroll at 360px.

## 3. Components

Reuse `.card`, `.btn`, `.btn.secondary`, `.btn:disabled`, `.hint`, `.hint.ok`, `.player-error` (for errors, it is already `role="alert"`-style). New CSS only: `.plan-compare` (grid above) and `.plan-current` (accent border). No new dependency. Dates formatted with `new Intl.DateTimeFormat('el-GR', {dateStyle:'long'})` on `validUntil`.

Behaviour:

- Pay: `POST /api/billing/checkout` with no body, then `window.location.assign(url)`. Button `disabled` and label "Μεταφορά…" while pending. The page does not reload on success (the browser leaves).
- Cancel: after confirm, `POST /api/billing/cancel`, replace plan state with the response. Focus moves to the status line (`tabIndex={-1}`, `data-testid="plan-status"`).
- Return from Stripe lands on `/billing/success` or `/billing/cancel` (T-existing routes, out of scope here).

## 4. States

- Loading: plan card shows a skeleton line (`.hint` "Φόρτωση…", `aria-busy="true"` on the card). No action area until loaded, so no flash of a wrong button.
- Not signed in (401): `.card` with text "Συνδέσου για να δεις τη συνδρομή σου" and `<Link class="btn" href="/login">`. The comparison still shows.
- Free, 18+: status "Δεν έχεις ενεργή συνδρομή", pay button.
- Free, under 18: ask-parent text, no pay button.
- Premium: status "Η συνδρομή ανανεώνεται στις {date}", cancel button (18+).
- Confirming cancel: confirm card visible, buttons enabled. While POST runs: both disabled, "Ακύρωση…" on confirm.
- Success (cancelled): status "Η συνδρομή σου ακυρώθηκε. Έχεις πρόσβαση μέχρι {date}", `.hint.ok` style, cancel area removed.
- Error: `<div class="player-error" role="alert" data-testid="plan-error">` with message, button "Δοκίμασε ξανά" (`.btn.secondary`) for plan load, pay and cancel. Map: 403 `MINOR_*` to ask-parent text, 503 to `notConfigured`, anything else to `error`. A failed cancel leaves the confirm card open.
- Empty: n/a.

## 5. Dark mode

Variables only: `--bg`, `--surface`, `--fg`, `--muted`, `--border`, `--accent`, `--accent-fg`, `--ok` (cancelled note), `--err` (error border via `.player-error`), `--radius`, `--s2..--s5`. No hard-coded colours.

## 6. Copy (namespace `billing`, new keys next to the T22 `limit*` keys)

| Key                                  | Greek                                                              |
| ------------------------------------ | ------------------------------------------------------------------ |
| `el.billing.title`                   | Συνδρομή                                                           |
| `el.billing.currentPlan`             | Το πλάνο σου                                                       |
| `el.billing.planFree`                | Δωρεάν                                                             |
| `el.billing.planPremium`             | Premium                                                            |
| `el.billing.currentBadge`            | Τρέχον                                                             |
| `el.billing.freeF1`                  | Περιορισμένοι έλεγχοι την ημέρα                                    |
| `el.billing.freeF2`                  | Περιορισμένες πλήρεις λύσεις την ημέρα                             |
| `el.billing.premiumF1`               | Απεριόριστοι έλεγχοι                                               |
| `el.billing.premiumF2`               | Όλες οι πλήρεις λύσεις                                             |
| `el.billing.statusFree`              | Δεν έχεις ενεργή συνδρομή.                                         |
| `el.billing.statusRenews(date)`      | Η συνδρομή ανανεώνεται στις {date}.                                |
| `el.billing.statusEnds(date)`        | Η συνδρομή σου ακυρώθηκε. Έχεις πρόσβαση μέχρι {date}.             |
| `el.billing.pay`                     | Αναβάθμιση                                                         |
| `el.billing.paying`                  | Μεταφορά…                                                          |
| `el.billing.askParent`               | Ζήτα από τον γονέα σου να αναλάβει τη συνδρομή.                    |
| `el.billing.cancel`                  | Ακύρωση συνδρομής                                                  |
| `el.billing.cancelConfirmText(date)` | Θα έχεις πρόσβαση μέχρι {date}. Μετά θα γυρίσεις στο δωρεάν πλάνο. |
| `el.billing.cancelConfirm`           | Ναι, ακύρωση                                                       |
| `el.billing.cancelBack`              | Όχι, κράτα τη                                                      |
| `el.billing.cancelling`              | Ακύρωση…                                                           |
| `el.billing.loading`                 | Φόρτωση…                                                           |
| `el.billing.loginNeeded`             | Συνδέσου για να δεις τη συνδρομή σου.                              |
| `el.billing.login`                   | Σύνδεση                                                            |
| `el.billing.retry`                   | Δοκίμασε ξανά                                                      |
| `el.billing.error`                   | Κάτι πήγε στραβά. Δοκίμασε ξανά.                                   |
| `el.billing.notConfigured`           | Οι πληρωμές δεν είναι διαθέσιμες αυτή τη στιγμή.                   |
| `el.billing.stripeNote`              | Η πληρωμή γίνεται με ασφάλεια μέσω Stripe.                         |

## 7. Accessibility

- One `<h1>`, plans are `<h2>`. Comparison lists are real `<ul>`. Current plan is also stated in text ("Τρέχον"), not only by colour.
- Focus order: pay or cancel button, then (in confirm) "Όχι, κράτα τη" / "Ναι, ακύρωση". When the confirm card opens, focus moves to `cancel-back` (the safe choice). Back closes it and returns focus to `cancel-btn`. After a successful cancel, focus goes to `plan-status`.
- Status changes (cancel success) are in `role="status"` (`aria-live="polite"`). Errors are `role="alert"`.
- Buttons >=48px, disabled state uses native `disabled`. Keyboard: Enter/Space on all buttons, no custom widgets. Contrast from existing tokens (`--fg`, `--muted` >=4.5:1). `:focus-visible` is the global rule. No animation.
- Test ids: `plan-card`, `plan-status`, `plan-action`, `pay-btn`, `ask-parent`, `cancel-btn`, `cancel-confirm`, `cancel-back`, `plan-error`.
- Playwright specs (one per AC):
  1. Under-18 user: `ask-parent` visible, `pay-btn` count 0.
  2. 18+ user: `page.route('**/api/billing/checkout', fulfill {url: <test URL on same origin>})`, click `pay-btn`, `expect(page).toHaveURL(url)`.
  3. Seed premium entitlement (+ stripe subscription row, mock `/api/billing/cancel` if Stripe is unconfigured): `plan-status` shows the renewal date, click `cancel-btn`, `cancel-confirm`, then `plan-status` shows the end date and `cancel-btn` is gone.
     Screenshots at 360px and 1024px, light and dark.
