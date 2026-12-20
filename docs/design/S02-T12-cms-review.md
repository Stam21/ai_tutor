# S02-T12 CMS review workflow UI

## 1. Purpose and user

Author or admin (never a student; `/cms` layout already redirects). Moves an exercise through draft, review, published, archived, and discusses the latest version with a reviewer. Extends the action bar and adds a panel in `ExerciseEditor` (S02-T11). Visual language is unchanged from `docs/design/S02-T11-cms-editor.md`.

## API facts that drive the UI

- `POST /api/cms/exercises/:id/transition` `{to}`. Allowed: draft to review|archived; review to draft|published|archived; published to archived; archived to nothing. Invalid gives 409.
- Publish gives 403 when the session user is `versions[0].createdBy`. Admin has NO exemption. Editing a draft makes the editor its `createdBy`, so the "creator" is whoever saved last.
- Saving content (PATCH with body or solution) resets status to `draft`.
- Comments: `GET|POST /api/cms/exercises/:id/versions/:versionId/comments`, body `{text}` (1-4000 chars, trimmed). Rows: `{id, authorId, text, createdAt}`, oldest first.
- The page needs the user id: `authClient.useSession().data.user.id`. The editor already fetches `versions[0]`, so keep `version.id` and `version.createdBy` in state (`isCreator = createdBy === user.id`).

## 2. Layout

**Action bar** (`.cms-actions`, sticky bottom, from T11): order is Save, then the state buttons, then badge, then status/error text. At 360px it wraps (`flex-wrap: wrap; gap: .5rem`), and every button has `min-height: 44px`. At 768px+ it stays in the left column and is one row.

**Buttons per status and role.** Save always comes first and is disabled when unchanged. A dirty form disables every transition button (hint `el.cms.saveFirst`), because a transition acts on the saved version.

| Status    | Creator (last saver)                                                                                                                 | Another author or admin                                                      |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| draft     | Υποβολή για έλεγχο (`.btn.secondary`), Αρχειοθέτηση (`.btn.secondary`)                                                               | same as creator (they may submit or archive; editing makes them the creator) |
| review    | Επιστροφή σε πρόχειρο, Αρχειοθέτηση. The Δημοσίευση button is NOT rendered. Instead `<p class="hint">` `el.cms.creatorCannotApprove` | Δημοσίευση (`.btn`, primary), Επιστροφή σε πρόχειρο, Αρχειοθέτηση            |
| published | Αρχειοθέτηση                                                                                                                         | Αρχειοθέτηση                                                                 |
| archived  | no buttons, `.hint` `el.cms.archivedNote`                                                                                            | same                                                                         |

The approve button is hidden for the creator. It is never rendered as disabled, because the acceptance criterion is that the creator never sees an enabled one. The API 403 stays as the backstop. Archive opens an inline confirm (see States) and is not a single click.

**Review panel** (below the form, a `.card` with `<section aria-labelledby="cm-h">`). It is a heading `h2` "Σχόλια" with the version number in `<small>` ("Έκδοση 3"), then the list, then the form.

- List: `<ul>` with no bullets, `gap: .75rem`. Each item shows a `<small class="hint">` line (author, date `el-GR` `dd/MM/yyyy HH:mm`), then the text in `<p>` with `white-space: pre-wrap; overflow-wrap: anywhere`. Own comments get the label "Εσύ" in place of the author id (shortcut: no author names in the API, so other authors show as "Συντάκτης"; upgrade when the API returns names).
- Form: `label` + `textarea` (min-height 4.5rem, full width) and a `.btn` "Δημοσίευση σχολίου". At 360px it is one column, with the button full width. At 768px+ the button sits right-aligned under the textarea.
- At 768px+ the panel sits in the left column under the steps, above the action bar. At 360px it is a fifth tab, "Σχόλια", in the existing tablist (`TABS` gets `['review', el.cms.tabReview]`). The tab bar is already `.row` and wraps.
- The comment list scrolls inside the card at `max-height: 24rem; overflow-y: auto` (desktop only). Never horizontal.
- The panel is only shown when the exercise has an id (not on `/cms/neo`).

## 3. Components

Reuse `.card`, `.row`, `.btn`, `.btn.secondary`, `.hint`, `.error`, `.notice`, `Badge` from `./shared`, and `fieldProps`/`Err`. Add `Badge` cases for `archived` (`--card/--fg`, border `--muted`, line-through text). New client component `ReviewPanel` in `apps/web/app/cms/review-panel.tsx` (props: `exerciseId`, `versionId`, `userId`). The action buttons stay inside `ExerciseEditor`, sharing its `status` state. New CSS only: `.cms-comments` (list reset plus the scroll cap).

## 4. States

- Default: per table above. Comment list is fetched when the panel mounts and when `versionId` changes.
- Loading: transition button shows `el.cms.loading` and every action button is disabled (`aria-busy` on the bar). Comments: `<p role="status">` `el.cms.loading`.
- Empty: `.hint` `el.cms.commentsEmpty`.
- Posting: the button is disabled, the text is kept. On success append the returned row to the list (no reload), clear the textarea, and move focus back to the textarea. A `role="status"` span announces `el.cms.commentPosted`. On failure keep the text, show `.error role="alert"` `el.cms.commentFailed` linked with `aria-describedby`, and mark the textarea `aria-invalid`. Empty or whitespace-only text disables the button (client mirror of `min(1)`); over 4000 chars shows `.error` `el.cms.commentTooLong` and the counter is not needed.
- Transition error: top `.error role="alert"` in the bar. 403 gives `el.cms.errApprove`, 409 gives `el.cms.errTransition` and reloads the exercise so status and buttons resync. Network error gives `el.cms.saveFailed`.
- Transition success: update `status`, show `role="status"` message `el.cms.statusChanged`, and refetch the exercise (new `versions[0]`). After publish focus moves to the badge (`tabIndex=-1`).
- Archive confirm: clicking Αρχειοθέτηση swaps the bar's state buttons for `<p>` `el.cms.archiveConfirm` and two buttons, "Ναι, αρχειοθέτηση" (`.btn`) and "Άκυρο" (`.btn.secondary`). Focus goes to "Άκυρο". Escape cancels, and focus returns to Αρχειοθέτηση. Archived is final (no unarchive in the API).
- Disabled: see the dirty rule above. Archived exercise: the form fields stay editable by T11 rules; no extra lock (shortcut: PATCH on archived is not blocked by the API; add a read-only mode if that changes).

## 5. Dark mode

Variables only: `--bg --fg --card --muted --accent --accent-fg --err --warn-bg --warn-fg`. Comment items use `border-left: 3px solid var(--muted)`, and own comments use `var(--accent)`. The panel is `.card`, the textarea follows the T11 `textarea` rule (`background: var(--bg); color: var(--fg); border: 1px solid var(--muted)`). Badges: archived `--card/--fg` with a `--muted` border. No hard-coded colours.

## 6. Copy (`el.cms.*`)

Actions: Δημοσίευση (`approve`) · Επιστροφή σε πρόχειρο (`backToDraft`) · Αρχειοθέτηση (`archive`) · Ναι, αρχειοθέτηση (`archiveYes`) · Άκυρο (`cancel`) · Να αρχειοθετηθεί η άσκηση; Δεν αναιρείται. (`archiveConfirm`)
Hints: Αποθήκευσε πρώτα τις αλλαγές (`saveFirst`) · Δεν μπορείς να εγκρίνεις τη δική σου έκδοση. Ζήτησε από άλλον συντάκτη. (`creatorCannotApprove`) · Η άσκηση είναι αρχειοθετημένη (`archivedNote`)
Status: Αρχειοθετημένο (`statusArchived`) · Η κατάσταση άλλαξε (`statusChanged`)
Errors: Δεν μπορείς να εγκρίνεις τη δική σου έκδοση (`errApprove`) · Η ενέργεια δεν επιτρέπεται σε αυτή την κατάσταση (`errTransition`)
Comments: Σχόλια (`tabReview`, also the h2) · Έκδοση (`version`) · Σχόλιο (`commentLabel`) · Δημοσίευση σχολίου (`commentPost`) · Δεν υπάρχουν σχόλια ακόμη (`commentsEmpty`) · Το σχόλιο δημοσιεύθηκε (`commentPosted`) · Το σχόλιο δεν στάλθηκε. Δοκίμασε ξανά. (`commentFailed`) · Το σχόλιο έχει έως 4000 χαρακτήρες (`commentTooLong`) · Εσύ (`you`) · Συντάκτης (`otherAuthor`)
Reuse existing: `loading`, `saveFailed`, `forbidden`, `submit`, `statusDraft/Review/Published`.

## 7. Accessibility

- Every control has a visible label. The comment `textarea` has a `label` ("Σχόλιο"), and its error is linked by `aria-describedby`.
- The comment list is `<ul aria-label="Σχόλια">`, not `aria-live`; the `role="status"` message announces new posts instead (avoids reading the whole list).
- Focus order: form, steps, comment list, comment textarea, post button, action bar. After posting, focus returns to the textarea. After archive confirm opens, it goes to "Άκυρο".
- Errors use `role="alert"`; success uses `role="status"`. Buttons are real `<button>`s, reachable by Tab, with the `outline: 2px solid var(--accent)` focus ring. Touch targets are at least 44px.
- Status is never colour alone: the badge has text. The hidden-approve explanation is text (`creatorCannotApprove`), available to screen readers.
- Contrast is at least 4.5:1 on `--card` and `--bg` in both themes (existing variables).
- Playwright spec should cover: the creator sees no "Δημοσίευση" in review, a second author can publish, a posted comment appears without reload, and there is no horizontal scroll at 360px.
