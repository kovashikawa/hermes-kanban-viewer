# Accessibility

This project is a read-only board viewer, so nearly all of it is text, tables, and links. Keeping it usable with a keyboard and a screen reader is part of the definition of done, not a later pass. This page records what is implemented today and what is not. It does not claim conformance with WCAG or any other standard, because nothing here has been audited against one.

## Supported environments

Both halves target current Chromium, Firefox, and WebKit. The standalone UI needs JavaScript; without it the `<noscript>` block points at `/api/snapshot`, which returns the whole board as JSON. The Hermes Desktop page runs inside the Desktop app's Chromium and inherits its theme.

## What is implemented

- Semantic landmarks in the standalone UI: `<aside>`, `<nav aria-label="Board views">`, `<header>`, and `<main tabindex="-1">`, with one `<h1>` per view and `<h2>`/`<h3>` section headings.
- Navigation is real `<a>` elements, with `aria-current="page"` on the active view. Close and column-scroll controls are real `<button>` elements with `aria-label`.
- Every search field, filter, and sort control carries an `aria-label`.
- `Esc` closes the ticket drawer, and `Enter` or `Space` opens a focused card, row, or graph node (`keydown` handlers in `static/app.js`, `onKeyDown` in `plugin/desktop/plugin.js`).
- The drawer is `role="dialog"` with `aria-modal="true"` and an accessible name, and it takes focus when it opens.
- Status is never color alone. Each status pill pairs a glyph with its text label, and the connection indicator pairs its dot with text such as "Connected" or "Connection failed".
- Decorative icons and glyphs are marked `aria-hidden="true"`.
- `:focus-visible` draws a 2px outline in both halves.
- `prefers-reduced-motion: reduce` disables animation, transitions, and smooth scrolling.
- Light and dark both work. The standalone UI declares `color-scheme: light dark` and ships a `prefers-color-scheme: dark` palette; the Desktop page is built entirely on the host's `--ui-*` theme variables.
- In the standalone UI, errors and loading states are announced through `aria-live="polite"`. The Desktop page has no live region yet.

## Known limitations

- Clickable cards, table rows, run rows, graph nodes, and chips are `div`, `article`, `tr`, or `g` elements given `tabindex="0"` and `role="button"`. They are reachable and operable, but `role="button"` on a `<tr>` hides that row's table semantics from assistive technology.
- The drawer does not trap focus. `Tab` can reach the page behind it, and closing the drawer does not return focus to the element that opened it.
- There is no skip link, so keyboard users tab past the whole sidebar on every view.
- The ticket table has no `<caption>`, and its `<th>` cells have no `scope`.
- The dependency graph is one SVG with a single `aria-label`. Parent and child relationships are conveyed visually only, not as text.
- Board polling re-renders content every five seconds without announcing what changed.
- Some inputs and selects replace the focus outline with a border and box shadow, which may be invisible under forced-colors or high-contrast modes. Forced colors are not handled anywhere.
- Color contrast has not been measured, and no screen reader, magnification, or automated audit (axe, Lighthouse) runs in CI.

## Reporting a barrier

Open a GitHub issue using the [bug report form](https://github.com/kovashikawa/hermes-kanban-viewer/issues/new?template=bug_report.yml) and say which surface (Desktop plugin or standalone server), which view, and which assistive technology or input method you were using. Accessibility barriers are treated as bugs, not feature requests. There is no email contact for this project.
