# S03-T14 Block renderer completion (design brief)

## 1. Purpose and user

Greek student (15-18) reading an exercise in `ExerciseRenderer` (`apps/web/app/exercise-renderer.tsx`), mostly on a phone. Many use a screen reader or zoom. The author sees the same output in the CMS preview. Block types in the schema: `text`, `image` (mediaId, alt), `table`, `part`, `graph` (config only), `code`. Tokens come from S03-T29 (`--surface`, `--card`, `--border`, `--fg`, `--muted`, `--err`, `--warn-bg`, `--warn-fg`, `--radius-sm: 8px`, `--s1..--s6`).

## 2. Layout

All blocks sit in `.exercise`: column max 44rem, `overflow-wrap: anywhere`, 16px/1.5 text, 16px (`--s4`) vertical gap between blocks. Nothing may make the page scroll sideways at 360px. Wide content scrolls inside its own box.

| Block | 360px                                                                                                                                                                                           | 768px and up                 |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| text  | paragraphs, 12px gap. Inline KaTeX flows with the text. `$$..$$` is centered and gets `overflow-x: auto` (exists) plus `tabindex="0"` and a visible focus ring so keyboard users can scroll it. | same, column capped at 44rem |
| part  | label `a)` bold, then prompt on the same line. Keep the existing markup.                                                                                                                        | same                         |
| table | `.exercise-table` scrolls inside its box. Cell borders use `--border` (replace `--muted`). Header cells use `--card` fill.                                                                      | same                         |
| code  | `pre` with `--card` fill, 12px padding, `--radius-sm`, scrolls inside. 14px monospace.                                                                                                          | same                         |
| image | see 2.1                                                                                                                                                                                         | see 2.1                      |
| graph | see 2.2                                                                                                                                                                                         | see 2.2                      |

### 2.1 Image

- Markup is `<figure>` with `<img>`. The `alt` is required by the schema and goes straight to `alt`. There is no caption field, so no `<figcaption>` for now. Do not show alt as visible text. Add `// shortcut: no caption field` and upgrade when the schema gets `caption`.
- Size: `max-width: 100%`, `height: auto`, `max-height: 70vh`, `object-fit: contain`, centered. It never upscales past its natural size. Frame: 1px `--border`, `--radius-sm`. In dark mode the frame sits on `--surface`. A transparent PNG with dark lines stays readable on a `#ffffff` background inside the frame, so the image box always has a white background (the only fixed colour allowed; give it the token `--media-bg`, #ffffff in both modes).
- Loading: `loading="lazy"`, `decoding="async"`. Until the image loads the box shows a `--card` skeleton at a 16:9 min-height of 160px. There is no spinner and no layout jump beyond that.
- Failure (`onError`, so the renderer part that handles it is a small client component): replace the image with a box, `--card` fill, dashed `--border`, 16px padding, with the text `el.render.imageFailed` and below it the `alt` text in `--muted` 14px, so the content is not lost. The box has `role="img"` and `aria-label` set to the alt. The text is not announced as an alert, since it is not blocking.

### 2.2 Graph (static only)

- Not interactive now. The `config` is JSXGraph-style and unvalidated. The renderer does not run JSXGraph, because that is a large client dependency. It shows a `<figure>` placeholder card: 16:9, min-height 160px, `--card` fill, `--border`, centered icon-less text `el.render.graphStatic`.
- Text alternative: read `config.alt` (string) and `config.caption` (string) if they exist. Render `alt` as visible `<figcaption>` (14px, `--muted`), because a sighted student also needs it. Give the figure `role="img"` and `aria-label` set to the alt. If `alt` is missing, use `el.render.graphNoAlt` as both label and caption.
- Ask the schema owner (not this task): add `alt: string.min(1)` to the graph block so the text alternative is required like for images. Until then it is optional and the generic string covers it.
- If the image/SVG pipeline later renders a static graph as a media file, reuse the image block layout (2.1).

### 2.3 Invalid formula

- `Rich` must not throw. Use `throwOnError: true` inside `try/catch`. Do not rely on `throwOnError: false`, because it paints the error in red inside KaTeX output and the acceptance test needs to detect failure.
- On failure render `<code class="math-fallback">` with the raw source including its `$` delimiters, followed by a visually small notice. Style: monospace 14px, `--card` fill, 1px `--warn-fg` bottom border, 2px 6px padding, `--radius-sm`, `overflow-wrap: anywhere`. For `$$` blocks it is `display: block`, with `overflow-x: auto`.
- Notice: a `<span class="visually-hidden">` carrying `el.render.formulaError`, placed after the code. It is not `role="alert"`, because many formulas on a page would flood the reader. Sighted users see the code styling plus a `title` with the same string. Only the failed span changes. The rest of the page renders as before.
- Same fallback in table cells and `part` prompts, because they use `Rich`.

## 3. Components

- Reuse: `ExerciseRenderer`, `Rich`, `.exercise`, `.exercise-table`, `.exercise pre`, `katex` and its CSS (already imported).
- New (small, same file or beside it): `MathFallback` (the code span), `ImageBlock` (client, for the load and error state), `GraphBlock`. Export no new public API.
- KaTeX `output: 'htmlAndMathml'` stays. KaTeX marks the visual HTML `aria-hidden="true"` and keeps the `<math>` in a visually hidden `.katex-mathml` span. Check that `katex.min.css` is loaded (it is) or the MathML shows twice.

## 4. States

- Default: as above.
- Loading: image skeleton only (2.1). Text, math and tables are server-rendered and have no loading state.
- Empty: a block with empty content cannot occur (schema `min(1)`). An empty `rows` is not valid either. Render nothing for an unexpected empty block.
- Error: invalid formula (2.3), image failure (2.1), unknown block type uses the existing `el.exercise.unsupportedBlock` with `role="note"`.
- Disabled and success: not applicable, since the renderer is read-only.

## 5. Dark mode

Only variables: `--fg` for text and formulas (KaTeX inherits `color`), `--surface`/`--card` fills, `--border` lines, `--muted` for alt/caption, `--warn-fg` for the fallback underline. Add `--media-bg` (#ffffff in both modes) for the image and graph canvas only. Formula colour is `currentColor`; do not set colours inside KaTeX output. Check that fraction bars and radicals show in dark mode, since they use `currentColor` borders.

## 6. Copy (add under `el.render` in `packages/i18n`; no Greek literals in code)

| key                                                                     | Greek                                                         |
| ----------------------------------------------------------------------- | ------------------------------------------------------------- |
| `el.render.formulaError`                                                | Ο τύπος δεν μπόρεσε να εμφανιστεί. Εμφανίζεται ο κώδικάς του. |
| `el.render.imageFailed`                                                 | Η εικόνα δεν φορτώθηκε.                                       |
| `el.render.imageLoading`                                                | Φόρτωση εικόνας…                                              |
| `el.render.graphStatic`                                                 | Γράφημα (στατική προβολή)                                     |
| `el.render.graphNoAlt`                                                  | Γράφημα χωρίς περιγραφή.                                      |
| Keep `el.exercise.part` and `el.exercise.unsupportedBlock` as they are. |

## 7. Accessibility

- Math: the `<math>` element is the accessible text (NVDA, VoiceOver and TalkBack read MathML). The visual HTML stays `aria-hidden`. Do not add `aria-label` to formula spans, since it would override the MathML.
- Fallback code: read as plain text including the `$`, then the hidden notice, so the user knows it is source.
- Images: `alt` always set. The failure box keeps the alt as `aria-label`. Decorative images do not exist (alt is required).
- Graph: `role="img"` with a label (2.2). No keyboard stops, since it is static.
- Focus order follows DOM order. The only new tab stops are scrollable regions: `.katex-display`, `.exercise-table`, `pre` get `tabindex="0"`, `role="region"` and an `aria-label` only if they overflow is not detectable, so keep it simple: always `tabindex="0"` with `:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }`.
- Contrast: text 4.5:1 or more, `--muted` above 7:1 (S03-T29). The fallback underline is not the only cue, since the monospace styling and the notice text carry the meaning too.
- Playwright (for the engineer): fixture with one block of each type, with one bad `$\frac{$` formula. Check that `.katex-mathml math` exists, that `code.math-fallback` shows the raw source, that sibling blocks render, and that there is no horizontal page scroll at 360px.
