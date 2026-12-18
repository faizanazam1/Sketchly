# 05: Canvas dot grid and selection colours

**What to build:** Give the Board a subtle dot grid and make the canvas's own UI colours match the tokens. The renderer draws a dot grid behind the Shapes: 1 px dots in `--color-border` (read once from the CSS custom property) every 24 Board units, following pan and zoom. When zoomed out so dots would be closer than 12 screen pixels, it draws every second (or fourth) dot instead, and below a set zoom it draws none. The grid is never part of an export. The selection outline, resize handles and marquee use `--color-accent`; handles are white squares with an accent border. Other Participants' selection colours stay their own.

**Blocked by:** 01 (Design foundations)

**Status:** ready-for-agent

- [ ] The grid follows pan and zoom and thins out when zoomed out, checked in screenshots at 3 zoom levels
- [ ] PNG and SVG exports contain no grid (a unit or e2e test checks this)
- [ ] Selection, handles and marquee use the accent colour
- [ ] A repaint with the grid stays under 2 ms at 1440×900 in the existing performance check, with 10,000 Shapes
- [ ] All tests pass
