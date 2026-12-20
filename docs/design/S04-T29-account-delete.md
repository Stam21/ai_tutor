# S04-T29 Διαγραφή λογαριασμού (design)

Repo check (main): no profile or settings page exists. `/pinakas` only has a greeting, chips, progress, feature cards and a sign-out button. So: new minimal client page `apps/web/app/logariasmos/page.tsx`, linked from `/pinakas`.

## 1. Purpose and user

A Greek student (15-18) who wants to delete their account and data (GDPR erasure). The action is destructive and irreversible, so it needs one clear warning and an explicit confirm. Billing records required by law are kept without identity.

## 2. Layout

Page `/logariasmos` (same shell as other pages: `<h1>` then content, no extra wrapper):

- 360px: `h1` "Λογαριασμός". Then a `.card` (padding `var(--s4)`) holding `h2` "Διαγραφή λογαριασμού", one `p.hint` summary (2 lines), then the trigger button. The button is full width (`width:100%`), `min-height:48px`, class `btn danger`. Everything is a single column, `gap: var(--s3)`, with no horizontal scroll (`overflow-wrap:anywhere`). Below it, a `Link` "Πίσω στον πίνακα" (`.btn secondary`, full width, 48px).
- 768px and up: the card has `max-width: 36rem`, the button is `width:auto; min-width:200px`, and the back link sits above the h1 as a plain link.
- Auth guard like `/pinakas`: `useSession`, and if signed out go to `router.replace('/syndesi')`. Render null while pending.
- Entry point: in `/pinakas`, put a `.chip` "Λογαριασμός" in `.lib-chips`, with the existing `icons.tsx` user icon if one exists (otherwise no icon). Do NOT put it in the account menu or the tab-bar sheet (outside scope).

## 3. Components

- Reuse the `LimitReachedDialog` pattern. The native `<dialog>` is opened with `showModal()`, and `close` is the single exit path. Add a new `DeleteAccountDialog` in `logariasmos/delete-dialog.tsx` and reuse the CSS classes `.limit-dialog` and `.limit-btns` (bottom sheet at 360px, centered `min(28rem, 100% - 2*var(--s5))` at 768px and up). The new dialog adds no new layout CSS.
- `.btn.danger` is new. One rule: `background: var(--err); color: var(--accent-fg); border-color: var(--err)`. Check contrast in both themes (see section 5).
- Dialog content order: `h2` (title), `p` (what is deleted) with a `ul` of 3 items, `p` (irreversible, `<strong>`), `p.hint` (billing records), error slot, `.limit-btns`.
- Button order in the dialog: Cancel first (`autoFocus`, `.btn secondary`), then Confirm (`.btn danger`). At 360px they are stacked with Cancel on top. At 768px and up they are in a row with `justify-content:flex-end`. The safe action gets initial focus.

## 4. States

- Default: trigger enabled, dialog closed.
- Dialog open: Cancel focused, background inert (native modal).
- Submitting: Confirm is `disabled`, label "Διαγραφή…", `aria-busy="true"` on the dialog. Cancel is also disabled and Esc is blocked (`onCancel` calls `preventDefault` while pending) so the request cannot be abandoned half-way. The backdrop click is ignored while pending.
- Error (network or non-2xx): the dialog stays open and buttons re-enable. Show `<p role="alert" className="error">` with the error copy. Cancel still works. No redirect.
- Success (2xx): `authClient.signOut()` (ignore its failure), then `router.replace('/')`. Do `router.refresh()` so header session state clears. No success toast, because the user lands on `/` signed out.
- Cancel (button, Esc or backdrop): the dialog closes and NO request is sent. Focus returns to the trigger button (`triggerRef.current?.focus()` in `onClose`, since native focus return is not guaranteed after React remounts).
- Request: `POST /api/account/delete`, body `{ confirm: true }`, `Content-Type: application/json`, `credentials: 'same-origin'`.
- Loading of the page: null until the session resolves. Empty: not applicable.

## 5. Dark mode

Only variables: `--surface` (dialog and card), `--card`, `--fg`, `--muted` (hints), `--border`, `--err` (danger button and error text), `--accent-fg` (danger button text), `.limit-dialog::backdrop` as is. No hex. Contrast: `--accent-fg` on `--err` is #fff on #b91c1c = 6.5:1 in light, and #0b1120 on #f87171 = 7.3:1 in dark. Both pass AA, but the engineer must still run axe in both `prefers-color-scheme` modes.

## 6. Copy (`packages/i18n`, namespace `account`; a new `account` namespace, since `el.nav.account` already exists)

| key                           | Greek                                                                         |
| ----------------------------- | ----------------------------------------------------------------------------- |
| el.account.title              | Λογαριασμός                                                                   |
| el.account.back               | Πίσω στον πίνακα                                                              |
| el.account.deleteHeading      | Διαγραφή λογαριασμού                                                          |
| el.account.deleteIntro        | Θα διαγράψεις μόνιμα τον λογαριασμό σου και τα δεδομένα σου.                  |
| el.account.deleteButton       | Διαγραφή λογαριασμού                                                          |
| el.account.dialogTitle        | Να διαγραφεί ο λογαριασμός σου;                                               |
| el.account.dialogLead         | Θα διαγραφούν:                                                                |
| el.account.dialogItemProfile  | το προφίλ και τα στοιχεία σύνδεσής σου                                        |
| el.account.dialogItemProgress | η πρόοδος, οι σημειώσεις και τα αποθηκευμένα σου                              |
| el.account.dialogItemSessions | όλες οι συνδεδεμένες συσκευές                                                 |
| el.account.dialogIrreversible | Η ενέργεια δεν αναιρείται.                                                    |
| el.account.dialogBilling      | Τα στοιχεία χρέωσης που απαιτεί ο νόμος διατηρούνται χωρίς την ταυτότητά σου. |
| el.account.confirm            | Ναι, διαγραφή                                                                 |
| el.account.confirming         | Διαγραφή…                                                                     |
| el.account.cancel             | Άκυρο                                                                         |
| el.account.error              | Δεν ήταν δυνατή η διαγραφή. Δοκίμασε ξανά.                                    |

## 7. Accessibility

- Dialog: `aria-labelledby` = title id, `aria-describedby` = the id wrapping the lead, list, irreversible and billing text (`dialogBody` div, or the first `p` if the engineer prefers). Native `showModal()` gives the focus trap and `inert` background.
- Focus order: trigger, then on open Cancel, Confirm. Tab wraps inside the dialog. Esc closes (unless submitting). On cancel, focus goes back to the trigger.
- On error, `role="alert"` is announced and focus stays on Confirm (do not move it).
- The trigger and the dialog buttons are real `<button type="button">`, min 48px, visible `:focus-visible` ring from the existing global style.
- The destructive meaning is carried by the text, not just by colour. The `ul` is a real list.
- Heading hierarchy: `h1` page, `h2` card, `h2` dialog (it is a separate modal context).
- Tests (Playwright, `e2e`): confirm sends exactly one POST with `{confirm:true}` and ends at `/` signed out. Cancel (button and Esc) sends no request, and the trigger has focus. Keyboard-only flow works (Tab, Enter, Esc). Run axe with the dialog open and closed, in light and dark. The error path (mock 500) shows the alert and keeps the dialog open.
