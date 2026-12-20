# S03-T03 Browse tree (subject -> chapter -> section -> exercises)

Builds on `docs/design/S03-T29-ui-redesign.md` (tokens, shell, `.chip`, exercise row, skeletons). Nothing there changes.

## 1. Purpose and user

Greek student, 15-18, on a phone at 360px, often in dark mode. They want to reach an exercise by following the book's structure (subject, chapter, section) with keyboard or thumb, in at most 4 taps. This is the "by book" alternative to the filter view at `/lysari/[subject]`.

## 2. Data and route

- Route: `/lysari/[subject]/tree` (server component). Fetch `GET /api/subjects/:id/tree` (`subjectTree`: `books[] -> chapters[] -> sections[]`, each ordered by `position` then `id`). Render in the response order. Never sort in the client.
- Books are flattened (`books.flatMap(b => b.chapters)`), as `/lysari/[subject]` already does. Topics and objectives are not shown.
- Section exercises: fetched on open from `GET /api/exercises?section=<id>`. GAP: the API supports only `chapter`, not `section`. Backend must add a `section` filter (zod, positive int), or the engineer falls back to `chapter` and shows the chapter's exercises under every section, which is wrong. Raise this before building.
- Entry link: a `Δες ανά κεφάλαιο` link (`.btn.secondary`, 44px) on `/lysari/[subject]` next to the h1, and a back link `Φίλτρα` on the tree page.

## 3. Layout

360px (one column, `main` padding 16px):

- Breadcrumb (existing: Λυσάρι / subject / Δομή βιβλίου), h1 = subject name, one-line intro in `--muted`.
- Tree `<ul aria-labelledby="tree-h">`, `h2#tree-h` is `Κεφάλαια`. Each level is a native `<details><summary>`. No JS for open and close.
  - Chapter `<details>`: `--surface` card, 1px `--border`, radius 12, gap 8px between cards. Summary 48px high, padding 0 16px, title (h3 17px/600, wraps, no truncation), chevron right.
  - Section `<details>` inside the chapter: indent 16px with a 2px `--border` left line. Summary min-height 48px, 16px text, chevron.
  - Exercise rows inside a section: the exercise row from T29 §3 (64px min, one `<a>`), indent 16px. Status badge is skipped (T29 shortcut).
- Chevron 20px inline SVG, `currentColor`, rotates 90deg when open (no rotation under `prefers-reduced-motion`).
- Long Greek titles wrap (`overflow-wrap:anywhere`). `scrollWidth <= clientWidth` at 360.

768px and up:

- Tree in one column, max-width 44rem, centred under the h1. Summary rows 52px. Hover (pointer only): border `--accent`. No sidebar.
- Chapters stay collapsed by default, so the page stays short.

## 4. Components

Reuse: `Breadcrumb`, `.btn.secondary`, `.notice`, `.badge`, the exercise row, `loading.tsx` skeleton style, `error.tsx`. New: `tree.tsx` (client, small) holding only the section `<details onToggle>` that lazy-fetches exercises. Chapters and sections render on the server. No tree library, no `role="tree"` (it needs arrow-key management; native details is simpler and works with Tab and Enter).

## 5. States

- Default: all collapsed. A section with `?open=<sectionId>` in the URL starts open (for back navigation).
- Section loading (after open): inside the section, 2 skeleton rows (`--card`, 64px, no animation under reduced motion), and `aria-busy="true"` on the list.
- Section empty: `.notice` with `el.tree.sectionEmpty`.
- Section error: `<p role="alert">` with `el.tree.sectionError` and a `.btn.secondary` `el.lysari.retry` that refetches. The section stays open.
- Tree empty (no chapters): `.notice` with `el.tree.empty`. A chapter with no sections shows `el.tree.chapterEmpty` as plain `--muted` text.
- Page loading: `loading.tsx` with 4 skeleton chapter cards (48px, `--card`).
- Page error: existing `error.tsx` (`role="alert"` plus retry). Unknown subject: existing `not-found.tsx`.
- Disabled: none. Success: none (read only).

## 6. Dark mode

Variables only, no hex: page `--bg`, cards `--surface`, lines `--border`, text `--fg`, secondary text `--muted`, skeleton and hover fill `--card`, open-summary fill `--accent-soft`, chevron and focus ring `--accent`, error text `--err`. Dark uses borders, no shadows.

## 7. Copy (add to `packages/i18n`; existing `el.lysari.*` stay)

| key                    | Greek                                                  |
| ---------------------- | ------------------------------------------------------ |
| `el.tree.title`        | Δομή βιβλίου                                           |
| `el.tree.intro`        | Διάλεξε κεφάλαιο και ενότητα για να δεις τις ασκήσεις. |
| `el.tree.link`         | Δες ανά κεφάλαιο                                       |
| `el.tree.back`         | Φίλτρα                                                 |
| `el.tree.sections(n)`  | `${n} ενότητες`                                        |
| `el.tree.exercises(n)` | `${n} ασκήσεις`                                        |
| `el.tree.empty`        | Δεν υπάρχουν ακόμη κεφάλαια για αυτό το μάθημα.        |
| `el.tree.chapterEmpty` | Δεν υπάρχουν ενότητες.                                 |
| `el.tree.sectionEmpty` | Δεν υπάρχουν ακόμη ασκήσεις σε αυτή την ενότητα.       |
| `el.tree.sectionError` | Δεν φορτώθηκαν οι ασκήσεις.                            |
| `el.lysari.retry`      | Δοκίμασε ξανά (reuse if present)                       |

Summary `aria-label` is not needed: the visible title is the name. The count (`sections(n)`, `exercises(n)`) is a 14px `--muted` second line in the summary, part of its text.

## 8. Accessibility

- Native `<details><summary>`: Tab reaches each summary, Enter or Space toggles it, so keyboard only (Tab, Enter) opens a section and lists its exercises. The browser exposes the open state (`aria-expanded` semantics). Do not add `role` overrides. Do not put a link or button inside `<summary>`.
- After a section opens, focus stays on its summary. The next Tab goes to the first exercise link. `aria-busy` is set while loading, and the error is announced by `role="alert"`.
- Tab order is the DOM order, which equals the API order: chapter, its sections, their exercises, next chapter.
- Landmarks: lists are labelled (`aria-labelledby` the h2 for the chapter list; each section's `<ul>` uses `aria-label` = the section title). Heading levels: h1 subject, h2 chapters, h3 chapter titles. Section titles are summary text, not headings.
- Focus: global `:focus-visible` ring (2px `--accent`, offset 2px) on summaries and links. Summary background must not hide the ring (the ring uses `outline-offset`, not `overflow:hidden` on the card).
- Targets at least 44px. Contrast 4.5:1 for text, 3:1 for chevrons, borders and ring. Open state is shown by chevron rotation plus `--accent-soft` fill, not colour alone.
- Playwright (360x740 and 1280x800, light and dark): Tab to a section summary, press Enter, expect its exercises visible. Assert the section order equals the API response order, and `scrollWidth <= clientWidth`.
