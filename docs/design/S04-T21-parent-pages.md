# S04-T21 Parent pages: accept link, child weekly summary, request parent link

Note: designer had no shell, so `git fetch` was not run. Built on the T34 brief in the working tree (`docs/design/S04-T34-parent-signup-home.md`). Engineer: re-check the real T34 code and reuse its classes.

## 1. Purpose and user

- `/goneis/syndesi?token=`: a parent (adult) who clicked the emailed link.
- `/goneis/paidia/[childId]`: a linked parent reading one child's last 7 days.
- `/syndesi-gonea`: a student aged 15+ asking a parent to link (reached from the student's profile; the email link from T33 pre-fills `?email=`).

## 2. Layout

All pages: one `<main>` column, `max-width: 44rem`, left aligned, `var(--s4)` vertical rhythm, `overflow-wrap: anywhere`, no fixed widths, no horizontal scroll at 360px.

### 2.1 `/goneis/syndesi?token=` (360px)

1. `<h1>` "Σύνδεση με παιδί".
2. Token missing: `p.error[role=alert]` only (see states). Otherwise read the session client-side.
3. Not signed in: `<p>` explaining, then two full-width `.btn` (min-height 48px, stacked, `var(--s3)` gap): "Σύνδεση" (primary, to `/syndesi?next=<this url>`) and "Δημιουργία λογαριασμού γονέα" (`.btn.secondary`, to `/eggrafi?type=parent&next=<this url>`). Engineer: use whatever `next`/return param the existing auth pages support; if none, store the token in `sessionStorage` and restore it. Never put the token in any other URL or log.
4. Signed in as parent: `<p>` "Θα συνδεθείς με το παιδί που σου έστειλε την πρόσκληση.", then one `.btn` "Επιβεβαίωση σύνδεσης" (full width). Click posts `POST /api/parent-link/accept {token}`. On success: `window.location.assign('/goneis/paidia')`.
5. Signed in as student: `p.error[role=alert]` "Αυτός ο λογαριασμός είναι μαθητή. Συνδέσου ως γονέας." plus a `.btn.secondary` sign-out.

> =768px: same order; buttons `width: auto; min-width: 220px`, side by side in a flex row (`gap: var(--s3)`).

### 2.2 `/goneis/paidia` change to the T34 list

Each child row becomes `<a class="card card-link">` (existing `.pd .card-link` flex pattern, min-height 48px): name in `<strong>`, a "Εβδομαδιαία σύνοψη" `<small>` and a chevron, to `/goneis/paidia/<childId>`. Empty state and invite form are unchanged.

### 2.3 `/goneis/paidia/[childId]` (360px)

1. Back link "← Τα παιδιά μου" (text link, min-height 48px).
2. `<h1>` child name; `<p class="hint">` "Τελευταίες 7 ημέρες".
3. Stats: `.pd-stats` grid, 2 columns at 360px, 4 cards: "Χρόνος μελέτης" (e.g. `2 ώρ. 15 λ.`), "Προσπάθειες" (number), "Ακρίβεια" (`%`), "Σερί" (`N ημέρες`). Each `.card` with value (large, `<strong>`) and label (`small`, `--muted`, 14px).
4. `<h2>` "Σημεία που θέλουν δουλειά": `<ul class="list">` of up to 3 `.card` rows, each with objective name `<strong>` and the explanation line from the API (e.g. `3/5 σωστές στο §2.4`) in `<small>`. No links (a parent does not practise).
5. `<p class="hint">` footer: the data is an estimate.

> =768px: stats grid 4 columns in one row; the rest unchanged.

### 2.4 `/syndesi-gonea` (360px)

1. `<h1>` "Ζήτα σύνδεση γονέα".
2. `<p class="hint">` explaining: the parent gets an email, nothing is shared until they accept.
3. `label` + `input type="email"` (`autoComplete="off"`, `inputMode="email"`, value from `?email=` validated client-side with zod, ignored if invalid), field error under it.
4. `.btn` full width "Στείλε αίτημα". Then the confirmation.

> =768px: input and button on one row (`flex`, `gap: var(--s3)`, button `width: auto; min-width: 200px`), same as the T34 invite form. Reuse that markup and CSS; if it is a component, share it.
> Student profile: add one link row "Σύνδεση γονέα" to `/syndesi-gonea`, only when age >= 15. Under 15 the row is absent.

## 3. Components

Reuse: `.card`, `.card-link`, `.list`, `.hint`, `.error`, `.btn`, `.btn.secondary`, `.pd-stats` (globals.css:499), T34 invite form, `authClient`. New: none. Page files: `goneis/syndesi/page.tsx` (+ client `accept-button.tsx` like `epivevaiosi/confirm-button.tsx`), `goneis/paidia/[childId]/page.tsx`, `syndesi-gonea/page.tsx`. Format minutes with an existing duration helper if the `/pinakas` dashboard has one; reuse it.

## 4. States

Accept page:

- Token valid (signed-in parent): confirm button enabled. Busy: `disabled`, label unchanged. Success: redirect (no intermediate page).
- Token invalid, used or expired (400/404/410): `p.error[role=alert]` "Ο σύνδεσμος δεν ισχύει ή έχει ήδη χρησιμοποιηθεί. Ζήτα από το παιδί να στείλει νέο αίτημα.", plus a link to `/goneis/paidia` if signed in. No confirm button. Do not say which of the three it was.
- Network/5xx: `p.error[role=alert]` `el.form.genericError`, button re-enabled.
- Loading session: `p.hint[role=status]` "Φόρτωση…", `min-height: 4rem`.
  Summary page:
- Loading: `role="status"` "Φόρτωση…", stats area `min-height: 12rem` (no jump).
- Success: as 2.3.
- Another child's id / not linked (403 or 404): `p.error[role=alert]` "Δεν έχεις πρόσβαση στη σύνοψη αυτού του παιδιού." plus link back to `/goneis/paidia`. No child data, no name rendered.
- Other error: `el.form.genericError` plus `.btn.secondary` "Ξαναδοκίμασε".
- Empty weak objectives: the `<h2>` stays; one `.card` with `<p>` "Δεν υπάρχουν αδύναμα σημεία αυτή την εβδομάδα." (testid `weak-empty`).
- No activity (attempts 0): stats show `0` / `0 λ.`, accuracy shows "—" (not `0%`), plus `p.hint` "Δεν υπάρχει δραστηριότητα αυτή την εβδομάδα."
  Request page:
- Default: input empty or pre-filled, button enabled. Under 15: `p.error[role=alert]` "Η σύνδεση γονέα είναι για μαθητές 15 ετών και άνω." and no form.
- Invalid email: zod check before any request; field error with `aria-describedby`, `aria-invalid`, focus the input, send nothing.
- Busy: button `disabled`. Success: `role="status"` "Στείλαμε το αίτημα. Ο γονέας θα το δει στο email του.", button stays disabled while the same value is unchanged (one request per submit; double click sends one). Same message if the email has no account (no leak).
- Server error: `p.error[role=alert]` `el.form.genericError`. Not shown as success.

## 5. Dark mode

Variables only: `--bg`, `--fg`, `--muted`, `--card`, `--border`, `--accent`, `--accent-fg`, `--err`, `--radius`, `--s1..--s5`. No hex or rgb in new CSS. Do not use colour alone: accuracy and streak carry text labels; errors have text, not just red.

## 6. Copy (namespace `parent`, `el.parent.*`)

| Key                                                                            | Greek                                                                                      |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `acceptTitle`                                                                  | Σύνδεση με παιδί                                                                           |
| `acceptSignedOut`                                                              | Για να συνδεθείς με το παιδί σου, συνδέσου ή φτιάξε λογαριασμό γονέα.                      |
| `acceptSignIn`                                                                 | Σύνδεση                                                                                    |
| `acceptSignUp`                                                                 | Δημιουργία λογαριασμού γονέα                                                               |
| `acceptBody`                                                                   | Θα συνδεθείς με το παιδί που σου έστειλε την πρόσκληση.                                    |
| `acceptConfirm`                                                                | Επιβεβαίωση σύνδεσης                                                                       |
| `acceptInvalid`                                                                | Ο σύνδεσμος δεν ισχύει ή έχει ήδη χρησιμοποιηθεί. Ζήτα από το παιδί να στείλει νέο αίτημα. |
| `acceptWrongRole`                                                              | Αυτός ο λογαριασμός είναι μαθητή. Συνδέσου ως γονέας.                                      |
| `acceptSignOut`                                                                | Αποσύνδεση                                                                                 |
| `childSummaryLink`                                                             | Εβδομαδιαία σύνοψη                                                                         |
| `backToChildren`                                                               | ← Τα παιδιά μου                                                                            |
| `summaryPeriod`                                                                | Τελευταίες 7 ημέρες                                                                        |
| `statTime`                                                                     | Χρόνος μελέτης                                                                             |
| `statAttempts`                                                                 | Προσπάθειες                                                                                |
| `statAccuracy`                                                                 | Ακρίβεια                                                                                   |
| `statStreak`                                                                   | Σερί                                                                                       |
| `streakDays`                                                                   | {n} ημέρες                                                                                 |
| `weakTitle`                                                                    | Σημεία που θέλουν δουλειά                                                                  |
| `weakEmpty`                                                                    | Δεν υπάρχουν αδύναμα σημεία αυτή την εβδομάδα.                                             |
| `noActivity`                                                                   | Δεν υπάρχει δραστηριότητα αυτή την εβδομάδα.                                               |
| `summaryNote`                                                                  | Οι τιμές είναι εκτιμήσεις.                                                                 |
| `summaryForbidden`                                                             | Δεν έχεις πρόσβαση στη σύνοψη αυτού του παιδιού.                                           |
| `requestTitle`                                                                 | Ζήτα σύνδεση γονέα                                                                         |
| `requestHint`                                                                  | Ο γονέας θα πάρει email. Τίποτα δεν μοιράζεται αν δεν το αποδεχτεί.                        |
| `requestLabel`                                                                 | Email γονέα                                                                                |
| `requestSubmit`                                                                | Στείλε αίτημα                                                                              |
| `requestInvalid`                                                               | Γράψε ένα έγκυρο email.                                                                    |
| `requestSent`                                                                  | Στείλαμε το αίτημα. Ο γονέας θα το δει στο email του.                                      |
| `requestTooYoung`                                                              | Η σύνδεση γονέα είναι για μαθητές 15 ετών και άνω.                                         |
| `profileLink`                                                                  | Σύνδεση γονέα                                                                              |
| Reuse from T34: `loading`, `retry`, `homeTitle`. Reuse `el.form.genericError`. |

## 7. Accessibility

- `<h1>` per page, then `h2` (no skipped levels). Child rows are real links with the child name as accessible text; the chevron is `aria-hidden`.
- Focus: accept page focuses the `<h1>` (`tabIndex=-1`) on load only when showing an error; otherwise normal order (explainer, buttons). After a failed confirm, focus returns to the button. Request invalid email moves focus to the input.
- Errors `role="alert"`, success and loading `role="status"`. Enter submits the request form. Stats cards are plain text, readable in order "label value" (put the label first in DOM, or use `aria-label` on the card).
- Touch targets >= 48px. Contrast: `--fg`/`--muted` on `--card` at 4.5:1 or better in both themes; hints >= 14px. Global `:focus-visible` ring.
- Test ids: `accept-confirm`, `accept-error`, `child-link`, `summary-time`, `summary-accuracy`, `summary-attempts`, `weak-item`, `weak-empty`, `summary-forbidden`, `request-email`, `request-submit`, `request-sent`.
- Playwright AC: (a) parent opens the dev-console link, signs up, confirms, and sees the child on `/goneis/paidia`; (b) summary shows seeded time, accuracy and weak objectives; (c) another child's URL shows `summary-forbidden` and no data; (d) `/syndesi-gonea?email=a@b.gr` shows the pre-filled value and a submit sends exactly one `POST /api/parent-link/request`; (e) a used token shows `accept-error`; (f) axe at 360px and 1280px, both themes, on all three pages.
