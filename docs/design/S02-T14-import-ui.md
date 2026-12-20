# S02-T14 Import exercises from .docx / .tex

## 1. Purpose and user

Author or admin (CMS). Uploads one Word or LaTeX file, gets one draft per exercise, then opens each draft to finish it. Students never see it (the `/cms` guard from T11 already applies).

API (read from `apps/api/src/content/import.ts` and `ImportController`): `POST /api/cms/import?format=docx|tex&subject=<slug>&difficulty=1..5` (difficulty optional, default 3). The body is the raw file bytes with no multipart, so send `fetch(url, { method: 'POST', body: file })`. Success is `{ drafts: [...] }`; each item is the created exercise (the engineer must confirm it has `id` and `title`; the link is `/cms/<id>`). Errors are 400, 403 or 401. The server messages are English (`file empty or too large`, `not a valid .docx...`, `not a text .tex file`, `no exercises found`, `too many exercises (max 100)`, `file too large`), and the 400 field errors are `{ message, errors }`. The UI never shows server text. It maps the error to Greek by status and by a check on the client before sending. Max 5 MB, max 100 exercises.

## 2. Layout

Entry point: in `ExerciseList`, the header `.row` (space-between) gets a second button next to "Νέα άσκηση", `.btn.secondary` "Εισαγωγή από αρχείο". It toggles a `.card` import panel just under the header and above the filters (`aria-expanded`, `aria-controls="import-panel"`). No new route, so the list stays mounted and shows the new drafts after a reload (call `load()` after success).

**360px:** header `.row` wraps (`flex-wrap`, gap 0.5rem), and the buttons are at least 44px high. The panel is a `form.card`, one column, gap 0.9rem, in this order:

1. `label` "Αρχείο" + `<input type="file" name="file" accept=".docx,.tex,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/x-tex,text/x-tex">`, then a `.hint` "Αρχεία .docx ή .tex, έως 5 MB".
2. `label` "Μάθημα" + `select` (same `subjects` as the filters, required, no "Όλα" option).
3. `label` "Δυσκολία" + `select` 1–5, default 3.
4. `.row`: `.btn` "Εισαγωγή" (submit) + `.btn.secondary` "Ακύρωση".
   Below the form, the result region (section 4). No table, no horizontal scroll (file names use `overflow-wrap: anywhere`).

**768px+:** the panel form becomes a `.row` (fields `flex: 1 1 12rem`, the file field `flex: 2 1 16rem`), and the buttons sit on the same row. The result list uses the same `.cms-stack grid cms-results` as the list (cards `minmax(16rem,1fr)`).

Format comes from the file extension (`.docx` or `.tex`, case-insensitive), so there is no format select. Any other extension is a client error.

## 3. Components

Reuse: `.card`, `.row`, `.btn`, `.btn.secondary`, `.hint`, `.error`, `.notice`, `Badge` and `statusLabel` from `./shared`, and `Link`. New: `ImportPanel` (client, `apps/web/app/cms/import-panel.tsx`), used by `ExerciseList` only. No new CSS (the `.cms-stack` and `.cms-results` classes already exist).

## 4. States

- Default: panel closed. Open: the file input is empty, the subject is empty (a "Επίλεξε μάθημα" placeholder option with `value=""`, required), the difficulty is 3. Focus moves to the file input when it opens.
- Client validation, before any request, with `<span class="error" role="alert">` under the field and `aria-invalid="true"`, `aria-describedby`: no file (`importNoFile`), wrong extension (`importBadType`), size over 5 MB = 5 * 1024 * 1024 bytes (`importTooBig`, which also shows the actual size in MB), no subject (`importNoSubject`). Focus goes to the first invalid field.
- Pending: the submit button is `disabled` with the text "Εισαγωγή…", the file, select and cancel controls are disabled, and `<p role="status">` "Εισαγωγή αρχείου…" appears. There is no real progress bar (the API gives no progress; shortcut: an indeterminate message, upgrade with XHR progress if 5 MB uploads feel slow).
- Success: the panel's form stays, with the file input cleared. A `section tabindex="-1"` with `aria-labelledby` on its h2 gets focus. It holds `<h2>` "Δημιουργήθηκαν N πρόχειρα" (`importDone(n)`, with a singular form for 1) and the list of `.card` (one per draft): `<Link href="/cms/{id}"><strong>{title}</strong></Link>` + `Badge status="draft"`. Below, a `.hint` "Έλεγξε κάθε πρόχειρο: η λύση είναι κενή και πρέπει να γραφτεί πριν τη δημοσίευση" (`importReview`). The list under the panel reloads (`load()`).
- Empty result (server 400 `no exercises found`): the error message `importNone`.
- Error (a single `<p class="error" role="alert">` above the buttons, which does not hide the form, so the author can retry with another file). Map by status: 400 with a "file too large" / "empty" → `importTooBig`; 400 any other → `importInvalid` (the file is not valid or no exercises found; the same text avoids guessing from English strings); 401/403 → `forbidden` (existing key); network or 5xx → `el.lysari.error` (existing).
- Disabled: submit is disabled while pending. It is not disabled for an empty form, since the client errors above explain what is missing.

## 5. Dark mode

Only variables: `--card`, `--bg`, `--fg`, `--muted` (field and card borders), `--accent` (focus ring, links), `--err` (error text and `.field-invalid` border). The badge reuses the T11 rules (draft `--warn-bg/--warn-fg`). No hard-coded colours.

## 6. Copy (keys in `el.cms.*`)

- `import`: Εισαγωγή από αρχείο
- `importFile`: Αρχείο
- `importHint`: Αρχεία .docx ή .tex, έως 5 MB
- `importSubjectPick`: Επίλεξε μάθημα
- `importSubmit`: Εισαγωγή
- `importPending`: Εισαγωγή…
- `importWorking`: Εισαγωγή αρχείου…
- `importCancel`: Ακύρωση
- `importDone(n)`: n === 1 ? 'Δημιουργήθηκε 1 πρόχειρο' : `Δημιουργήθηκαν ${n} πρόχειρα`
- `importReview`: Έλεγξε κάθε πρόχειρο. Η λύση είναι κενή και πρέπει να γραφτεί πριν τη δημοσίευση.
- `importNoFile`: Διάλεξε ένα αρχείο
- `importBadType`: Επιτρέπονται μόνο αρχεία .docx ή .tex
- `importTooBig`: Το αρχείο είναι πολύ μεγάλο. Το όριο είναι 5 MB.
- `importNoSubject`: Διάλεξε μάθημα
- `importInvalid`: Το αρχείο δεν μπορεί να διαβαστεί ή δεν περιέχει ασκήσεις. Έλεγξε το αρχείο και δοκίμασε ξανά.
- `importMax`: Το αρχείο έχει πάνω από 100 ασκήσεις. Χώρισέ το σε μικρότερα αρχεία. (shown when the 400 body says "too many"; the engineer may keep a single `importInvalid` if the body cannot be told apart)
  Existing keys reused: `subject`, `difficulty`, `forbidden`, `statusDraft`, `lysari.error`.

## 7. Accessibility

- Every control has a visible `label`. The file input is a native input (no custom drop zone), so keyboard and screen readers work. The hint is linked with `aria-describedby`.
- The toggle button has `aria-expanded` and `aria-controls`. Cancel closes the panel and returns focus to the toggle.
- Focus order: file, subject, difficulty, submit, cancel, then the result region. After success, focus goes to the result section (`tabindex="-1"`). After an error, focus goes to the error (`tabindex="-1"` on the `role="alert"` paragraph) or the first invalid field.
- `role="alert"` for errors, `role="status"` for pending. Do not use both on the same text. Disabled controls use `disabled`, not only styling.
- Touch targets are at least 44px. The focus ring is `outline: 2px solid var(--accent)`. Error text has the 4.5:1 contrast of `--err` on `--card`, plus a border change, so colour is not the only cue.
- Playwright spec (for the engineer): upload a small .docx and a .tex, see N links to `/cms/<id>`; upload a 6 MB file and see `importTooBig` without a request; a `.pdf` shows `importBadType`.
