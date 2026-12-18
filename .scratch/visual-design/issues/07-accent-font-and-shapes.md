# 07: Teal accent, new font, softer shapes and brush

Status: done (built by the lead directly)

## What to build

Follow-up to 06 from user feedback: use a gradient other than purple, remove the "Connected" chip from the header,
make the shapes and the brush look better, and use a better font.

## Acceptance criteria

- [x] The indigo accent is replaced by a teal accent (`#0e7490`) and one teal-to-blue gradient token, used only on the brand mark, primary buttons and the active tool. The favicon and theme colour match.
- [x] The header shows no connection chip while connected. Connecting and offline still show it (amber pulse, red). The element keeps `data-testid="connection-status"` and `data-status`, and stays a live status for screen readers.
- [x] Plus Jakarta Sans (self-hosted, pinned exactly) replaces Inter for the interface and for Board text on the canvas, in the text box and in SVG exports. The canvas repaints once the font has loaded.
- [x] Rectangles have soft rounded corners; arrows have a lighter, softened head with a round-capped shaft; sticky notes are rounded cards with a soft shadow and no outline. The SVG export matches.
- [x] Freehand strokes have smooth curved edges, round caps and a sine pressure ease.
- [x] The partial-repaint check in `e2e/perf.spec.ts` allows anti-aliasing differences on curved edges cut by a repaint clip (at most 64 levels per channel). It still fails on stale paint (checked by breaking the painted bounds: 133 stray pixels).
- [x] typecheck, lint, unit tests, server tests, and the full e2e suite (`--repeat-each 2`) pass.

## Notes

The palette's colour values are left as they are: Boards store them, and many tests use them.
