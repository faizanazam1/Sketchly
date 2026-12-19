# 05: Canvas dot grid and selection colours

**What to build:** Give the Board a subtle dot grid and make the canvas's own UI colours match the tokens. The renderer draws a dot grid behind the Shapes: 1 px dots in `--color-border` (read once from the CSS custom property) every 24 Board units, following pan and zoom. When zoomed out so dots would be closer than 12 screen pixels, it draws every second (or fourth) dot instead, and below a set zoom it draws none. The grid is never part of an export. The selection outline, resize handles and marquee use `--color-accent`; handles are white squares with an accent border. Other Participants' selection colours stay their own.

**Blocked by:** 01 (Design foundations)

**Status:** ready-for-agent

- [x] The grid follows pan and zoom and thins out when zoomed out, checked in screenshots at 3 zoom levels
- [x] PNG and SVG exports contain no grid (a unit or e2e test checks this)
- [x] Selection, handles and marquee use the accent colour
- [x] A repaint with the grid stays under 2 ms at 1440×900 in the existing performance check, with 10,000 Shapes
- [x] All tests pass

## Comments

Builder (design/d05). The canvas paints a dot grid in screen space after clearing and before the Shapes (`src/canvas/grid.ts`): one batched path of 1 device-pixel dots in `--color-border`, every 24 Board units, doubled while closer than 12 px, and nothing once the step would exceed 96. Colours are read once from the CSS custom properties with token fallbacks (`src/canvas/palette.ts`). The Board surface is white through `src/canvas/canvas.css`; the renderer clears to transparent. Selection outline, handles and the marquee use the accent; the marquee is a 1 px accent stroke over an 8% accent fill. The `outline` overlay is shared with shape-placement and box-drawing previews, so those also get the solid marquee style. Other Participants' colours are unchanged. PNG export now paints through `paintExport` in `src/export/png.ts`, which never touches the grid; `src/export/exportGrid.test.ts` guards this.
