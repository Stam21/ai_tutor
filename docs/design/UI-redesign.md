# UI redesign

The look is a squared maths notebook in bright colours, with Greek letters as characters. Code: `apps/web/app/globals.css` (tokens at the top), `app/letters.tsx`, `app/landing.tsx`.

## Tokens

- Colours: `--cobalt` (brand, actions), `--sun`, `--coral`, `--mint`, `--sky`, `--ink`. Each bright colour has a `-deep` partner for edges. Text on a bright colour is always `--ink`, on cobalt always white, in both themes.
- Surfaces, text and borders use the theme tokens (`--bg`, `--surface`, `--card`, `--fg`, `--muted`, `--border`, `--accent`), never a bright colour directly.
- Type: Geologica for headings and numbers, Noto Sans for text (it has polytonic Greek). Both are self-hosted.

## Parts

- `Letter`: Π is the logo and the student's side. The others are opponents and subjects. Always decorative.
- `PageHead`: the coloured head of a page, one per page, holds the `h1`. Pages of one subject take `subjectHead(slug)`.
- `SubjectTile`: colour and sign of a subject.
- Plain heads stay on the exercise page, the CMS and the legal pages, where the content comes first.

## Motion

Things move or scale, they never fade, so contrast holds at every moment. All motion sits inside `prefers-reduced-motion: no-preference`.

## Checks

`apps/web/preview/looks.spec.ts` opens every page at 360, 768 and 1280 px in light and dark. It fails on sideways overflow and on serious accessibility findings, and saves a screenshot of each.
