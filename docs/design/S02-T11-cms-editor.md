# S02-T11 CMS editor with live preview

## 1. Purpose and user

Author or admin on a laptop (360px must work for list and metadata only). Creates and edits exercises, saves drafts, sees the student view live. Students hitting `/cms` are redirected to `/` (no flash of CMS content; check role before render).

## 2. Layout

Routes: `/cms` (list), `/cms/neo` (new), `/cms/[id]` (edit). `main` is capped at 40rem, so `/cms` needs a wrapper `.cms` with `max-width: 80rem; margin: 0 auto; padding: 1rem`. This replaces the global `main` width for these pages only.

**List, 360px:** h1 + `.btn` "Νέα άσκηση" (row, space-between). Filters in a `.card` as a `form` (single column, gap 0.9rem): subject select, difficulty select, status select, tag input, `.btn` "Φιλτράρισμα". Results are a stack of `.card` (gap 0.75rem), one per exercise: title (bold, link), `<small>` subject, difficulty, status badge, date. No table, so no horizontal scroll.
**List, 768px+:** filters become a `.row` (inputs `flex: 1 1 10rem`). Cards go into `.grid` with `minmax(16rem,1fr)`.

**Editor, 360px (single column, tabs):** a `.row` tab bar (`role="tablist"`): Μεταδεδομένα | Κείμενο | Απάντηση | Προεπισκόπηση. Each tab is `.btn.secondary`; the active one is `.btn` with `aria-selected`. Min touch target 44px. The sticky bottom bar (`.cms-actions`, sticky, bottom 0, `background: var(--card)`, `border-top: 1px solid var(--muted)`, like `.cookie`) holds Αποθήκευση (.btn), Υποβολή για έλεγχο (.btn.secondary). The bar shows the status badge.
**Editor, 768px+:** the tab bar is hidden. Two columns, `.cms-split { display:grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap:1.5rem }`. Left: metadata `.card`, then blocks, then answer spec, then solution steps, stacked. Right: preview `.card`, `position: sticky; top: 1rem; max-height: calc(100vh - 2rem); overflow-y: auto`. The action bar is sticky at the bottom of the left column.

**Metadata form** (`.card`, fields in one column; at 768px+ title/source span 2 columns of a 2-col grid): title (text, required), subject (select), difficulty (select 1–5, labelled with the number), source (text), tags (text, comma separated, `.hint`), license (select). Each field is a `label` followed by `<span class="error" id="…-err">`.

**Block list:** an `<ol>` of `.card` (gap 0.75rem), one per block. Block head is a `.row` (space-between): type label + icon-less buttons `.btn.secondary` "Πάνω", "Κάτω", "Διαγραφή" (min 44×44px). Below the list, a `.row` of add buttons: Κείμενο, Μέρος, Τύπος, Εικόνα, Πίνακας, Κώδικας. Block bodies:

- text: `textarea` (min-height 6rem, `$…$` hint).
- part: label input (width 5rem) + prompt textarea.
- formula: MathLive `<math-field>` (min-height 3rem, border like `input`), stored as `$$latex$$` in a text block. Under it, a read-only LaTeX `<code>` in `.hint` (so keyboard users can edit the raw TeX in a textarea fallback).
- image: file input (accept image/png,jpeg,webp), then alt `input` (required, shown before upload completes), thumbnail `max-width: 12rem`.
- table and code: textarea with the rows or source (shortcut: raw cells, one row per line).

## 3. Components

Reuse: `.card`, `.grid`, `.row`, `.btn`, `.btn.secondary`, `.hint`, `.error`, `.notice`, `form`, `label`, `input`, `select`, and `ExerciseRenderer` unchanged. Preview passes the draft `body` and `mediaUrl={(id) => '/api/cms/media/' + id}` if that endpoint serves drafts. Otherwise a blob URL map keyed by mediaId.
New (client-only, in `apps/web/app/cms/`): `ExerciseList`, `ExerciseEditor`, `BlockEditor`, `MathField` (wraps MathLive, dynamic import with `ssr:false`), `AnswerSpecEditor`, `StepsEditor`. New CSS only: `.cms`, `.cms-split`, `.cms-actions`, `.badge`, `textarea` (same rules as `input`, `resize: vertical`, `width:100%`), `.field-invalid` (`border-color: var(--err)`). Preview is debounced 250ms.
Answer spec editor: type select (αριθμητική / κειμένου / πολλαπλής), then fields per type, within a `.card`. Solution steps: ordered list of textareas with Πάνω/Κάτω/Διαγραφή, same pattern as blocks.

## 4. States

- Default: draft editor, status badge "Πρόχειρο".
- Loading: list shows `<p role="status">` "Φόρτωση…"; the editor disables Save and shows the same text. Upload shows "Ανέβασμα…" with the button disabled.
- Empty: list gives "Δεν βρέθηκαν ασκήσεις" + the new-exercise button. Empty block list gives a `.hint` "Πρόσθεσε το πρώτο μπλοκ".
- Error: server field errors go into the field's `.error` span (`role="alert"`, linked by `aria-describedby`, input gets `aria-invalid="true"` and `.field-invalid`). Block errors map by path (`blocks.2.alt`) to that block's card. A general error (network, 403) uses a top `.error` `role="alert"` message. Focus moves to the first invalid field after a failed save.
- Disabled: Save is disabled while saving, or when the form is unchanged.
- Success: `<p role="status">` "Αποθηκεύτηκε" next to Save for 4s. Create redirects to `/cms/[id]`.
- Unsaved changes: `beforeunload` prompt.

## 5. Dark mode

Only variables: `--bg`, `--fg`, `--card`, `--muted`, `--accent`, `--accent-fg`, `--err`, `--warn-bg`, `--warn-fg`. Status badges: draft `--warn-bg/--warn-fg`; in review `--card/--fg` with a `--muted` border; published `--accent/--accent-fg`. MathLive: set `math-field { background: var(--bg); color: var(--fg); border: 1px solid var(--muted); border-radius: .5rem; --caret-color: var(--accent); --selection-background-color: var(--card) }`. The KaTeX preview inherits `--fg`.

## 6. Copy (keys in `el.cms.*`)

title: Διαχείριση ασκήσεων (`title`) · Νέα άσκηση (`new`) · Επεξεργασία άσκησης (`edit`)
Filters: Φίλτρα (`filters`) · Μάθημα (`subject`) · Δυσκολία (`difficulty`) · Κατάσταση (`status`) · Ετικέτα (`tag`) · Φιλτράρισμα (`filter`)
Metadata: Τίτλος (`fieldTitle`) · Πηγή (`source`) · Ετικέτες (`tags`) · Χωρίζονται με κόμμα (`tagsHint`) · Άδεια χρήσης (`license`) · Μεταδεδομένα (`tabMeta`)
Tabs: Κείμενο (`tabBody`) · Απάντηση (`tabAnswer`) · Προεπισκόπηση (`tabPreview`)
Blocks: Κείμενο (`blockText`) · Μέρος (`blockPart`) · Τύπος (`blockFormula`) · Εικόνα (`blockImage`) · Πίνακας (`blockTable`) · Κώδικας (`blockCode`) · Πρόσθεσε το πρώτο μπλοκ (`blocksEmpty`) · Πάνω (`up`) · Κάτω (`down`) · Διαγραφή (`remove`) · Ετικέτα μέρους (`partLabel`)
Image: Αρχείο εικόνας (`imageFile`) · Εναλλακτικό κείμενο (`alt`) · Περιέγραψε την εικόνα για όσους δεν τη βλέπουν (`altHint`) · Το εναλλακτικό κείμενο είναι υποχρεωτικό (`altRequired`) · Ανέβασμα… (`uploading`)
Answer: Προδιαγραφή απάντησης (`answerSpec`) · Λύση βήμα-βήμα (`steps`) · Νέο βήμα (`addStep`) · Βήμα (`step`)
Actions: Αποθήκευση (`save`) · Υποβολή για έλεγχο (`submit`) · Αποθηκεύτηκε (`saved`) · Δεν αποθηκεύτηκε. Έλεγξε τα πεδία (`saveFailed`) · Έχεις μη αποθηκευμένες αλλαγές (`unsaved`)
Status: Πρόχειρο (`statusDraft`) · Σε έλεγχο (`statusReview`) · Δημοσιευμένο (`statusPublished`)
List: Φόρτωση… (`loading`) · Δεν βρέθηκαν ασκήσεις (`empty`) · Δεν έχεις πρόσβαση (`forbidden`)

## 7. Accessibility

- Every control has a visible `label`; the icon-less buttons have `aria-label` with the block number, e.g. "Διαγραφή μπλοκ 2" (`el.cms.removeN`).
- Tabs: `role=tablist/tab/tabpanel`, arrow keys switch tabs, Tab enters the panel.
- Reorder is by buttons, never drag only. After a move, focus stays on the same block's button, and a `role="status"` message says "Μπλοκ 2 από 4" (`el.cms.movedTo`).
- MathLive: `aria-label` "Τύπος", the virtual keyboard is on demand; the raw TeX textarea fallback is reachable by Tab.
- Preview region: `aria-label` "Προεπισκόπηση", `aria-live="off"` (avoid chatter while typing).
- Focus order: metadata, blocks (in order), answer, steps, action bar. Visible focus ring `outline: 2px solid var(--accent)`.
- Contrast: text on `--card` and `--bg` is at least 4.5:1 in both themes (existing variables). Error text is not the only cue, since the border and message also change.
