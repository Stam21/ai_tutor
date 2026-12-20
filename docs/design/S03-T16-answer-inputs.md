# S03-T16 Answer inputs (design brief)

Fills the slot of S03-T15 (`docs/design/S03-T15-player-shell.md`). Math in option or prompt text follows S03-T14 (`Rich`, KaTeX, MathML is the accessible text; no `aria-label` on formulas).

## 1. Purpose and user

Greek student (15-18), mostly on a phone, often dark mode. Gives one answer per part. The input stays usable anonymously, but **checking needs login**: anonymous users who press Έλεγχος see the T15 check error box with a login link (`el.player.loginToCheck`). This task adds no anonymous check path and no extra login UI.

## 2. Shared rules (all types)

- Slot lives inside the T15 part `<fieldset>`; its `<legend>` is the part label. The slot gets `aria-describedby="fb-{part}"`. Radio and checkbox groups reuse that fieldset (no nested fieldset); fill-in labels are per-field.
- Touch targets at least 48px high, 8px (`--s2`) gap. Text 16px minimum, so iOS does not zoom.
- Control: 1px `--border`, `--radius-sm`, `--card` fill, `--fg` text. Focus: 2px `--accent`, offset 2px. Selected: 2px `--accent` border, plus a filled mark (not colour alone).
- After check (from `PartFeedback` state): correct has 3px `--ok` left border on the group, incorrect has `--err`, pending has `--border`. The chosen options are NOT recoloured per option, because the client does not know the key. Text and icon come from T15 feedback.
- Editing any control clears that part's feedback (T15). While checking: `readOnly` for text inputs, and `disabled` plus `aria-disabled` for radios and checkboxes (50% opacity, `--muted`). Never cleared.
- Payload per type matches `answerPayload` in `packages/content-schema/src/answer-payload.ts`.

## 3. Per input type

Layout 360px: full-width stacked. 768px+: the answer card is 24rem, so it stays stacked. Options are never side by side, except Σωστό/Λάθος.

**Choices** (`answerSpec` mcq becomes `choices` with `selected:[i]`, multi_select becomes checkbox with `selected:[...]`)

- Radio for mcq, checkbox for multi_select. One row per option: min-height 48px, 12px padding, whole row is the `<label>`, native input 20px on the left, text with `Rich` (math allowed), long text wraps (`overflow-wrap:anywhere`).
- multi_select shows a `.hint` under the legend: `el.answer.multiHint`. Must pick at least 1 (schema min 1), so empty means no answer.
- Native `<input type=radio|checkbox>` with `accent-color: var(--accent)`. Arrow keys move inside a radio group, Space toggles.
- Ids: `choice-{part}-{i}`.

**Σωστό/Λάθος** (`true_false`, value is the Greek string)

- Two radios named per part, as two equal 48px segment labels in one row (each `flex:1`; fits at 360px). Selected has `--accent` border and a check mark prefix. Order: Σωστό then Λάθος.
- Values sent are exactly `Σωστό` / `Λάθος`; labels come from i18n and must equal them (a test asserts this).

**Numeric** (`numeric`, `value` number, optional `unit`)

- One `<input type="text" inputmode="decimal" autocomplete="off" autocapitalize="off" spellcheck="false">`, not `type=number` (it rejects the comma and breaks screen readers on locale). Width 100%, max 16rem; if the spec has a unit, a static `<span>` suffix in `--muted` is inside the row, linked by `aria-describedby`.
- Parse: trim, accept `,` or `.` as the decimal separator, accept the minus signs `-` and `−` (U+2212), strip spaces and `.` used as thousands only when a `,` is also present. Reject anything else. `1,5`, `1.5` and `-0,25` all work. Send a JS number. Display keeps what the student typed.
- Invalid text (letters, two separators) on blur or on check: inline error under the field `el.answer.numberInvalid`, `role="alert"` only on the check attempt, `aria-invalid="true"`. The request is not sent for this part.

**Fill-in** (`fill_blank`, `blanks: string[]`)

- One text input per blank, stacked, each with a visible label `el.answer.blankLabel(n, total)` ("Κενό 1 από 3"), height 48px, 100% wide. The blank count comes from the public spec (count only, never the accepted answers). The sentence with `____` stays in the statement (T14); no inline fields (inline breaks at 360px).
- Order = order in the statement. Enter moves to submit (T15 form); Tab moves to the next blank. Empty blanks send `""`; the part counts as answered if at least one is filled.

**Free text** (`free_text`, `text`, optional `selfAssessment`)

- `<textarea>` with a visible label `el.answer.freeTextLabel`, min 6 rows (144px), `resize: vertical`, 100% wide, 16px font, a live character count is not needed. Enter inserts a newline (T15).
- See sections 4 and 5. This is the only type with a self-assessment and a reveal.

**Out of scope:** `matching` (S03-T18), and `math` / `expression` and `ordering` inputs (not in this task; the Player shows `el.answer.unsupported` as plain text for them instead of a broken field).

## 4. Free text after submit: reveal and self-assessment

Order inside the part group, top to bottom: textarea, feedback line (`pending`, T15), Reveal panel, Self-assessment.

- **Hidden until submitted:** the model answer and rubric are not in the page HTML, not in props and not fetched before submit. They are requested through the S03-T12 full-solution reveal only after a successful check call for that part. If the answer text is edited afterwards, the panel stays (already seen) but the Έλεγχος button is available again.
- **Reveal panel** (`<section aria-labelledby>`, `--card` fill, 1px `--border`, `--radius`, 16px padding, 16px top margin): `<h3>` `el.answer.revealTitle` ("Υπόδειγμα απάντησης και κριτήρια", 16px bold). Then the model answer with `Rich` (math rendered), then a sub-heading `el.answer.criteriaTitle` and a checklist of the rubric items: `<ul>` with 24px check-box glyphs that are **decorative and not interactive** (a student-facing list, not a grade). Each item is one `<li>` with `Rich`. A `.hint` says `el.answer.revealNote` ("Δεν είναι βαθμολόγηση. Σύγκρινε μόνη/μόνος σου.").
- **Self-assessment** (only for free_text, shown only after the text is non-empty and submitted; before then not in the DOM): `<fieldset>` with `<legend>` `el.answer.selfAssessTitle`, three radios as equal 48px segments: Σωστό, Μερικώς, Λάθος (3 columns at 360px, each min 96px; text 14px bold). Nothing is preselected; `selfAssessment` is optional.
- **Saved value:** choosing a value is sent with the attempt (`selfAssessment`). If the attempt was already recorded, send it again as an update from the same check endpoint, with the same text. Saving state: radios `aria-busy`, then a `.hint` `el.answer.selfAssessSaved` (`--ok`, check icon). Error: `role="alert"` `el.answer.selfAssessError`, selection kept, the radios remain usable (retry by choosing again). Anonymous: the same login error as the check (nothing is saved).
- It never changes the feedback state; `pending` stays. No `--ok`/`--err` colour on the segments; only `--accent` for selection.

## 5. States (summary)

| state               | what the student sees                                                                                                         |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| idle                | empty controls, labels visible                                                                                                |
| selected/typed      | `--accent` border and mark, Έλεγχος enabled (T15)                                                                             |
| checking            | controls disabled/readOnly, button `aria-busy`                                                                                |
| correct / incorrect | T15 feedback and left border, no per-option colour                                                                            |
| pending (free text) | `el.player.pending`, then reveal panel, then self-assessment                                                                  |
| error               | T15 `role="alert"` box, `el.player.loginToCheck` when anonymous; text kept                                                    |
| reveal loading      | panel title and 2 skeleton lines (`--card`), `aria-busy`; failure shows `el.answer.revealError` with a `.btn.secondary` retry |

## 6. Dark mode

Only `--surface`, `--card`, `--border`, `--fg`, `--muted`, `--accent`, `--ok`, `--err`, `--warn-bg`, `--warn-fg`. No hard-coded colours. Selected-mark contrast at least 3:1 against `--card` in both themes, text 4.5:1. Marks use `currentColor` or `--accent`. Native controls get `color-scheme: light dark`.

## 7. Copy (add under `el.answer` in `packages/i18n`; no Greek in code)

| key                              | Greek                                                                     |
| -------------------------------- | ------------------------------------------------------------------------- |
| `el.answer.multiHint`            | Διάλεξε όλες τις σωστές απαντήσεις.                                       |
| `el.answer.true`                 | Σωστό                                                                     |
| `el.answer.false`                | Λάθος                                                                     |
| `el.answer.numberLabel`          | Η απάντησή σου (αριθμός)                                                  |
| `el.answer.numberInvalid`        | Γράψε έναν αριθμό, π.χ. 2,5.                                              |
| `el.answer.blankLabel(n, total)` | `Κενό ${n} από ${total}`                                                  |
| `el.answer.freeTextLabel`        | Γράψε την απάντησή σου                                                    |
| `el.answer.revealTitle`          | Υπόδειγμα απάντησης και κριτήρια                                          |
| `el.answer.criteriaTitle`        | Τι πρέπει να έχει η απάντηση                                              |
| `el.answer.revealNote`           | Δεν είναι βαθμολόγηση. Σύγκρινε μόνη/μόνος σου.                           |
| `el.answer.revealError`          | Δεν φορτώθηκε το υπόδειγμα.                                               |
| `el.answer.selfAssessTitle`      | Πώς πήγε η απάντησή σου;                                                  |
| `el.answer.partial`              | Μερικώς                                                                   |
| `el.answer.selfAssessSaved`      | Αποθηκεύτηκε.                                                             |
| `el.answer.selfAssessError`      | Δεν αποθηκεύτηκε. Δοκίμασε ξανά.                                          |
| `el.answer.unsupported`          | Αυτός ο τύπος ερώτησης δεν υποστηρίζεται ακόμη.                           |
| `el.player.loginToCheck`         | Συνδέσου για να ελέγξεις την απάντησή σου. (T15 key, text links to login) |

## 8. Accessibility

- Every control has a visible label or the part `<legend>`. Radio/checkbox groups are named by the fieldset legend; Σωστό/Λάθος has the legend and the options. Self-assessment has its own fieldset.
- Tab order: part slots in order; inside a radio group a single tab stop with arrow keys; the reveal panel has no tab stop (plain text) except KaTeX scroll regions (T14); then self-assessment, then Έλεγχος.
- When the reveal appears, do not move focus (the T15 summary focus rule applies); announce nothing extra beyond the T15 status region, because the panel is plain DOM the reader reaches in order. Focus stays on the button.
- Numeric error: `aria-invalid`, text linked by `aria-describedby` together with `fb-{part}` (space-separated ids).
- Colour is never the only signal (marks, icons, text). Hit targets at least 48px, check at 360px with zoom 200% and no horizontal scroll.

## 9. Playwright test ids

`part-{id}` (T15), then: choices `choice-{part}-{i}`; true/false `tf-{part}-true`, `tf-{part}-false`; numeric `numeric-{part}` (+ `numeric-error-{part}`); fill-in `blank-{part}-{n}`; free text `freetext-{part}`, `reveal-{part}`, `reveal-criteria-{part}`, `selfassess-{part}-correct|partial|wrong`, `selfassess-saved-{part}`.
Tests (one per type): select/type, press `check-btn`, expect `feedback-{part}` with `data-state` correct and incorrect (signed-in fixture); numeric `2,5` and `2.5` send the same value; anonymous check shows `check-error` with the login link and keeps the input. Free text: `reveal-{part}` count is 0 in DOM and network before submit, visible after; clicking `selfassess-{part}-partial` saves `Μερικώς` (API test reads the attempt).
