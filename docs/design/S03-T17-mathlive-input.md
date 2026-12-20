# S03-T17 MathLive math input (design brief)

Extends `docs/design/S03-T16-answer-inputs.md` (fieldset/legend, labels, `aria-describedby="fb-{part}"`, 48px targets, `--accent` focus) inside the S03-T15 player shell. Replaces the T16 `el.answer.unsupported` text for `expression` parts, and offers a math field for `free_text` when the part asks for a formula.

## 1. Purpose and user

Greek student (15-18), mostly on a phone, often dark mode. Types a formula such as `2(x+1)` and presses Έλεγχος. Checking needs login (T15/T16 rules unchanged).

## 2. Where the field sits

- Part kind `expression` (and any spec that sends `type: "math"`): one `<math-field>` in the slot, with a visible `<label>` above. It replaces the T16 text input for that kind.
- `numeric`: stays the T16 text input (a number needs no math keyboard). Not changed.
- `free_text`: stays the T16 textarea (prose). Not changed. If a free-text part needs a formula, the student uses the `expression` part kind; no toggle is added.
- Label: `el.math.label`. Help text (`.hint`, linked by `aria-describedby`): `el.math.help`. Slot keeps `aria-describedby="fb-{part}"` too (space-separated ids).

## 3. Layout

- 360px: full width, min-height 56px (grows with content), 16px font minimum (field `font-size:20px` for formulas), padding 8px 12px, 1px `--border`, `--radius-sm`, `--card` fill, `--fg` text. Long formulas scroll inside the field horizontally; the page never scrolls sideways. Under it a 40px-high `.btn.secondary` "keyboard toggle" (`el.math.keyboardToggle`, min 48px touch height) sits left, hint right-aligned or below if it wraps.
- 768px+: same, max-width 24rem (answer card). Physical keyboard is the main input; the toggle stays available.
- Spacing: `--s2` (8px) between label, field, toggle and hint.

## 4. Virtual keyboard (touch)

- Policy: `mathVirtualKeyboardPolicy="manual"`. The keyboard opens on focus via the field's focus handler (`mathVirtualKeyboard.show()`) only when the device is touch (`matchMedia('(pointer: coarse)')`). On desktop it opens only through the toggle. Never auto-open on page load.
- The keyboard is dismissible: the toggle, and the MathLive close key, both call `hide()`. Pressing Escape inside the field hides it. Dismiss does not clear the value.
- Not covering content: keyboard is not inset-overlay on the check button. Set `mathVirtualKeyboard.container` to a fixed bottom host `div#mk-host` and, while visible, add padding-bottom to the player root equal to the keyboard height (from the `geometrychange` event, `mathVirtualKeyboard.boundingRect.height`). After show, call `scrollIntoView({block:'nearest'})` on the field and then on the `feedback-{part}`/`check-btn` container so the field, the Έλεγχος button and the feedback line stay above the keyboard top. At 360x640 the keyboard is capped to 40% of the viewport height (`--keyboard-height` override via MathLive CSS variable, compact layout); the T15 sticky check bar sits above the keyboard (`bottom: var(--mk-h, 0)`).
- Keyboard colours: MathLive CSS variables mapped to `--card`, `--fg`, `--border`, `--accent` (no hard-coded colours); follows `prefers-color-scheme` and the app theme through those variables.

## 5. States

| state                  | what the student sees                                                                                                                                                                                                                                                       |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| idle                   | empty field, placeholder `el.math.placeholder`, 1px `--border`                                                                                                                                                                                                              |
| focused                | 2px `--accent` outline, offset 2px; keyboard on touch                                                                                                                                                                                                                       |
| filled                 | formula rendered; Έλεγχος enabled (`isAnswered` true when LaTeX is non-empty)                                                                                                                                                                                               |
| invalid LaTeX          | MathLive marks the error; field `aria-invalid="true"`, inline `.error` `el.math.invalid` (`role="alert"` only on a check attempt, same as the numeric error). The request is not sent for this part. Valid = non-empty and no `\placeholder`/parse-error nodes in the field |
| too long               | over 2000 chars: same inline error `el.math.tooLong`, no request                                                                                                                                                                                                            |
| checking               | `readOnly` (`field.readOnly = true`), keyboard hidden, 50% opacity on the toggle (`disabled`); value kept                                                                                                                                                                   |
| correct / incorrect    | T15 feedback and 3px `--ok`/`--err` left border on the slot (T16 rule)                                                                                                                                                                                                      |
| error (network, login) | T15 `role="alert"` box; value kept                                                                                                                                                                                                                                          |
| MathLive loading       | plain-text fallback is NOT shown; a 56px skeleton in `--card` with `aria-busy="true"` until the module is ready (dynamic import, client only)                                                                                                                               |

Editing clears the part's feedback (T15).

## 6. Value and payload

- Value sent: `{ type: "math", latex }` where `latex = field.getValue('latex')`, trimmed. 1 to 2000 characters, equal to the check API limit (over 2000 returns 400 in the API, so the client blocks it first). MathJSON is not sent (`mathJson` is optional and unvalidated in the schema); nothing else is added.
- Stored in the T16 `Value` as `[latex]` (string[]), so `isAnswered` and `toPayload` need an `expression` case only. Display keeps what the student typed.
- AC check: typing `2(x+1)` then `check-btn` gives latex `2(x+1)`; the API treats it equal to expected `2x+2` and the feedback is `correct`.

## 7. Fallback when MathLive fails to load

- If the dynamic import rejects or times out (8s): render a plain `<input type="text">` (same 48px height, `inputMode="text"`, `autocomplete="off"`, `spellcheck=false`, `lang="en"`) with the label `el.math.fallbackLabel` and a `.hint` notice `el.math.fallbackNotice` (`role="status"`, `--warn-bg` fill, `--warn-fg` text, plain-text LaTeX example `2(x+1)` and `\frac{1}{2}`). Same contract: it stores the raw string in `[latex]`, same 2000 limit, same error, same test ids (`math-input-{part}` is on whichever control is mounted; the added `data-mode="mathlive|fallback"`). A `.btn.secondary` retry (`el.math.retry`) remounts the field.

## 8. Dark mode

Only `--surface`, `--card`, `--border`, `--fg`, `--muted`, `--accent`, `--ok`, `--err`, `--warn-bg`, `--warn-fg`. MathLive internals set through its CSS variables (`--hue`, `--keyboard-*`, `--primary`) mapped to these. Contrast: text 4.5:1, focus ring and keyboard key borders 3:1 against `--card` in both themes.

## 9. Copy (add under `el.math` in `packages/i18n`; no Greek in code)

| key                      | Greek                                                                            |
| ------------------------ | -------------------------------------------------------------------------------- |
| `el.math.label`          | Γράψε την απάντησή σου (μαθηματική έκφραση)                                      |
| `el.math.help`           | Χρησιμοποίησε το πληκτρολόγιο ή το κουμπί για σύμβολα. Για κλάσμα πάτα /.        |
| `el.math.placeholder`    | π.χ. 2(x+1)                                                                      |
| `el.math.keyboardToggle` | Πληκτρολόγιο συμβόλων                                                            |
| `el.math.invalid`        | Η έκφραση δεν είναι σωστά γραμμένη. Έλεγξέ την.                                  |
| `el.math.tooLong`        | Η απάντηση είναι πολύ μεγάλη.                                                    |
| `el.math.fallbackLabel`  | Γράψε την απάντησή σου σε LaTeX                                                  |
| `el.math.fallbackNotice` | Δεν φορτώθηκε ο επεξεργαστής τύπων. Γράψε με κείμενο, π.χ. 2(x+1) ή \frac{1}{2}. |
| `el.math.retry`          | Δοκίμασε ξανά                                                                    |
| `el.math.fieldName`      | Πεδίο μαθηματικού τύπου                                                          |
| `el.math.empty`          | κενό                                                                             |

## 10. Accessibility

- `<math-field>` is exposed as a text field with the MathLive speech; set `aria-label` is NOT used: the visible `<label htmlFor>` names it (MathLive honours `aria-labelledby` pointing to the label id), `aria-describedby="math-help-{part} fb-{part}"`. If a given MathLive version ignores the external label, fall back to `aria-label={el.math.label}` on the element (the only case; visible text must equal it).
- Screen reader: MathLive speaks the formula (`mathVirtualKeyboard`/`speech` off by default for network; use built-in aria-live of the field, which reads the formula as text such as `2 times, open paren x plus 1`). Raw LaTeX is never read from the DOM; for the fallback the input is read as plain text, hence `lang="en"` and the notice. The submitted answer is echoed as a sr-only line `Απάντηση: <latex>` is NOT added (no new copy) - the field itself holds the value.
- Keyboard: Tab enters the field (one tab stop), arrow keys move inside the formula, `/` makes a fraction, `^` a power, `Escape` hides the virtual keyboard (and a second Escape leaves the field via Tab), `Enter` submits the T15 form (field `onKeyDown` Enter calls `form.requestSubmit()`; MathLive does not insert a newline). Tab then goes to the keyboard toggle, then Έλεγχος. The virtual keyboard keys are not in the tab order of the page; they are reachable by touch.
- Focus visible 2px `--accent`; targets 48px; works with 200% zoom, no horizontal page scroll.

## 11. Playwright test ids

`math-input-{part}` (the field or the fallback input, `data-mode`), `math-keyboard-toggle-{part}`, `math-error-{part}`, `math-fallback-notice-{part}`, plus T15 `check-btn`, `feedback-{part}` (`data-state`).
Tests:

1. Fill `math-input-{part}` with `2(x+1)` (field value set by typing; keyboard keys via the virtual keyboard buttons for the touch run), click `check-btn`, expect `feedback-{part}` `data-state=correct` when expected `2x+2` (signed-in fixture).
2. At 360x640 with pointer coarse, focus the field: keyboard visible; bounding boxes of `math-input-{part}` and `check-btn` and `feedback-{part}` have bottom <= the keyboard top (`mathVirtualKeyboard.boundingRect.top`) and no horizontal scroll.
3. Block the MathLive chunk (route abort): `data-mode=fallback`, notice visible, typing `2(x+1)` and check works.
4. 2001-character LaTeX: `math-error-{part}` visible and no request sent.

## 12. Dependency

`mathlive` is a new npm dependency and is added to `apps/web` only (`npm i mathlive -w web`; not to the root, `api` or any package). Load it with a client-only dynamic `import('mathlive')` inside the field component so it is not in the server bundle or other pages; its fonts and sounds are self-hosted from `apps/web/public` (`MathfieldElement.fontsDirectory`, sounds disabled), no CDN (GDPR, architecture section 6).
