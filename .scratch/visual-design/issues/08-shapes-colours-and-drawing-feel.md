# 08: Shape suite, full colours and drawing feel

Status: done (built by the lead directly)

## What to build

From user feedback after the first live use: the pen trails the cursor and catches up a moment later; there are
too few shapes compared with other whiteboards; users want more colours; and a blue placeholder box shows while
dragging out a shape instead of the shape itself.

## Acceptance criteria

- [x] The freehand draft reaches the pointer while drawing (measured: the ink end trailed by 6 px at 12 px steps, now within 1 px) and is drawn in the chosen stroke colour and width.
- [x] Dragging out any geo shape paints the real shape in its chosen style; the remote preview shows the same outline. No placeholder box.
- [x] Eight geo shapes (rectangle, ellipse, diamond, triangle, hexagon, star, cloud, heart), a line tool and double-headed arrows: 14 tools in all. The extra shapes sit behind a "More shapes" menu in the dock that shows the last one used, with shortcuts D, G, H, K, C, E and L.
- [x] New shapes paint, export to SVG and PNG, hit test on their outline, and take bound arrows at their outline.
- [x] Full palettes behind a "More colours" swatch for stroke, fill and sticky, with a hex field and the system colour picker; existing swatch values and test IDs are unchanged.
- [x] The style panel also shows while a drawing tool is active, and sets the style of new Shapes.
- [x] Unit tests (`board/geoShapes.test.ts`) and e2e tests (`e2e/shapes.spec.ts`) cover the above; typecheck, lint, unit, server and the full e2e suite (`--repeat-each 2`) pass.
