# S04-T34 Parent sign-up choice and parent home (`/goneis/paidia`)

## 1. Purpose and user

A parent/guardian (adult, Greek-speaking) who wants to follow a child's progress. Not a student. They sign up without birth date or school data, then link to a child who must send the request from the child's own account (child aged 15+). The parent never sees student practice pages.

## 2. Layout

360px, `/eggrafi` (existing form, one column, `label` rows, `var(--s3)` gap):

1. `<h1>` (existing `el.nav.signUp`), then `<SocialButtons />`.
2. New account-type choice, directly above the name field: `<fieldset class="seg">` with `<legend>` and two `<label class="opt segopt">` radios (`name="accountType"`, values `student` default, `parent`). Reuse `.seg`, `.opt`, `.segopt` (globals.css:403-411). Each option `min-height: 48px`, side by side (`flex: 1`), no wrap.
3. Name, email, password: unchanged.
4. Student mode: birth date, school type, class, group, parent email: unchanged.
5. Parent mode: those five fields are NOT rendered (unmounted, so their `required` cannot block submit). In their place one `<label class="opt">` checkbox "Είμαι γονέας/κηδεμόνας και ενήλικας", `required`, `min-height: 48px`.
6. Error `p.error[role=alert]`, legal hint, submit `.btn` (full width).

Submit in parent mode: `signUp.email({ name, email, password, accountType: 'parent', adultConfirmed: true })` (no birthDate, no schoolType/Class), then `window.location.assign('/goneis/paidia')`. Student mode still goes to `/pinakas`.

`/sinexeia-profilou` (OAuth users): same fieldset at the top of the form, above birth date. Parent mode hides the same fields, shows the same checkbox, posts `{ accountType: 'parent', adultConfirmed: true }` to `/api/profile/complete`, then `window.location.assign('/goneis/paidia')`. Extract the choice and checkbox into one shared component so both pages stay identical.

`/goneis/paidia` (360px), a `<main>` content column, `max-width: 44rem` (as `.pd .list`):

1. `<h1>` "Τα παιδιά μου".
2. Children section: `<ul class="list">` of `.card` rows (name in `<strong>`, no email shown). Or the empty state (section 4).
3. `<h2>` "Σύνδεση με παιδί", `<p class="hint">` explaining the flow.
4. Invite form: `label` + `input type="email"` (`autoComplete="off"`, `inputMode="email"`), field error under it, `.btn` full width (min-height 48px), then the confirmation.
   No horizontal scroll: `overflow-wrap: anywhere` on names, no fixed widths.

> =768px: same order and column (`max-width: 44rem`, left aligned). Invite form: input and button on one row (`display: flex; gap: var(--s3)`, button `width: auto; min-width: 200px`, aligned to input bottom). Sign-up fieldset keeps two options side by side, form width unchanged.

## 3. Components

- Reuse: `.seg`, `.opt`, `.segopt`, `.card`, `.list`, `.hint`, `.error`, `.btn`, `SocialButtons`, `authClient`.
- New: `AccountTypeChoice({ value, onChange })` plus the adult checkbox (shared by both pages), in `apps/web/app/account-type-choice.tsx`.
- New: `apps/web/app/goneis/paidia/page.tsx` (client component, fetches `GET /api/parent-link/children`, posts `POST /api/parent-link/invite`).
- Header: `SiteHeader` reads `data.user.accountType` (engineer: confirm the session field name from T33). If `'parent'`, render NO `<TabBar>`; `AccountMenu` gets a single link "Τα παιδιά μου" to `/goneis/paidia` plus the existing account/sign-out items, and no practice/progress entries. Brand link goes to `/goneis/paidia` for parents.
- Guard: a signed-in parent opening a student route is outside this task unless T33 already redirects; do not add new redirects. A student opening `/goneis/paidia` is redirected to `/pinakas` (same `useEffect` pattern as `sinexeia-profilou`).

## 4. States

- Sign-up default: "Μαθητής" selected, behaviour unchanged. Switching to "Γονέας" removes the five fields and shows the checkbox, unchecked. Switching back restores them (state kept in the page, values may reset).
- Sign-up submit: `busy` disables the button. Checkbox unchecked: native `required` blocks submit (browser message).
- Sign-up error: existing `p.error[role=alert]`.
- Parent home loading: `<p class="hint" role="status">Φόρτωση…</p>` (no layout jump: reserve `min-height: 4rem`).
- Parent home empty (`children: []`): `.card` with `<h2>` "Δεν έχεις συνδεδεμένα παιδιά ακόμη" and `<p>` explaining that the child sends the request from their own account, aged 15+. The invite form is still shown below it.
- Parent home list: one `.card` per child, name only (data-testid `child-item`).
- List load error: `p.error[role=alert]` with a retry `.btn.secondary`.
- Invite default: empty input, enabled button.
- Invite invalid email: client zod `email()` check BEFORE any request. Show a field error under the input (`p.error`, `id` referenced by `aria-describedby`, `aria-invalid="true"`, `role="alert"`), focus the input, send nothing.
- Invite busy: button `disabled`, label unchanged.
- Invite success: the SAME confirmation whether the email exists or not (`role="status"`), input cleared, focus stays on the input. A second submit replaces the message. Do not reveal existence.
- Invite server error (non-2xx, network): `p.error[role=alert]` "Κάτι πήγε στραβά. Δοκίμασε ξανά." (`el.form.genericError`). Not shown as success.
- Seeded link: the list re-fetches on mount only (no polling). Pending invites are not listed (not in the API).

## 5. Dark mode

Variables only: `--fg`, `--muted` (hints), `--card` and `--border` (cards, `.opt`), `--accent` and `--accent-fg` (selected option, `.btn`, checked checkbox `accent-color`), `--err` (field errors via `.error`), `--radius`, `--radius-sm`, `--s1..--s5`. No hard-coded colours. Selected option is also marked by the check mark (`.opt:has(input:checked) > span::before`), not by colour alone.

## 6. Copy (namespace `parent`, add `el.parent` to `packages/i18n`)

| Key                            | Greek                                                                                                |
| ------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `el.parent.accountTypeLegend`  | Ποιος κάνει την εγγραφή;                                                                             |
| `el.parent.accountTypeStudent` | Μαθητής                                                                                              |
| `el.parent.accountTypeParent`  | Γονέας                                                                                               |
| `el.parent.adultConfirm`       | Είμαι γονέας/κηδεμόνας και ενήλικας                                                                  |
| `el.parent.homeTitle`          | Τα παιδιά μου                                                                                        |
| `el.parent.loading`            | Φόρτωση…                                                                                             |
| `el.parent.loadError`          | Δεν φορτώθηκαν τα παιδιά.                                                                            |
| `el.parent.retry`              | Ξαναδοκίμασε                                                                                         |
| `el.parent.emptyTitle`         | Δεν έχεις συνδεδεμένα παιδιά ακόμη                                                                   |
| `el.parent.emptyBody`          | Το αίτημα σύνδεσης το στέλνει το παιδί από τον δικό του λογαριασμό. Πρέπει να είναι 15 ετών και άνω. |
| `el.parent.inviteTitle`        | Σύνδεση με παιδί                                                                                     |
| `el.parent.inviteHint`         | Γράψε το email του παιδιού σου. Θα πάρει το αίτημα και αποφασίζει εκείνο.                            |
| `el.parent.inviteLabel`        | Email του παιδιού                                                                                    |
| `el.parent.inviteSubmit`       | Στείλε αίτημα σύνδεσης                                                                               |
| `el.parent.inviteInvalid`      | Γράψε ένα έγκυρο email.                                                                              |
| `el.parent.inviteSent`         | Αν το email αντιστοιχεί σε λογαριασμό, το παιδί θα δει το αίτημά σου.                                |
| `el.parent.menuChildren`       | Τα παιδιά μου                                                                                        |

Server errors reuse `el.form.genericError`.

## 7. Accessibility

- Account type: `<fieldset><legend>`; radios are native inputs inside `label.opt` (arrow keys switch, Tab moves out). Checkbox is a native input with a visible label, 20px box, 48px row.
- Focus order (sign-up): social buttons, account type radios, name, email, password, [student fields | adult checkbox], legal links, submit. Switching type never moves focus away from the radio.
- Hidden fields are unmounted, not `display:none` with `required`, so keyboard users never hit invisible required inputs.
- Invite: `label` tied to input, field error via `aria-describedby` + `aria-invalid`, focus moved to the input on invalid. Enter submits. Confirmation in `role="status"` (polite), errors in `role="alert"`.
- Children list is a real `<ul>`; empty-state headings follow `h1 > h2`.
- Contrast: `--fg`/`--muted` on `--bg`/`--card` meet 4.5:1 in both themes (existing tokens). Hints stay at 14px minimum. Focus ring is the global `:focus-visible` rule.
- Touch targets >=48px. No animation added.
- Test ids: `account-type-parent`, `adult-confirm`, `child-item`, `parent-empty`, `invite-email`, `invite-submit`, `invite-sent`, `invite-error`. Playwright AC: run axe at 360px and 1280px on `/eggrafi` (both modes) and `/goneis/paidia` (empty and listed); assert exactly one `POST /api/parent-link/invite` on a valid email and zero on an invalid one.
