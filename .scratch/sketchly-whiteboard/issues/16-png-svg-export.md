# 16: PNG and SVG export

**What to build:** Any Participant, including Viewers and Participants on a Locked Board, can export the selected Shapes, or the whole Board if nothing is selected, as PNG or SVG, built from Board model queries. Options: background on or transparent, and 1× or 2× scale for PNG. Every Shape kind exports, including freehand strokes, text, sticky notes and Bound arrows.

**Blocked by:** 05 (Ellipse, styling and stacking order), 06 (Freehand strokes), 07 (Text and sticky notes), 12 (Arrows and Bound arrows)

**Status:** ready-for-agent

- [ ] Export produces SVG directly from Shapes and PNG from an offscreen canvas
- [ ] Selection-only export when something is selected; whole Board otherwise
- [ ] Background and transparency options work; PNG exports at 1× and 2×
- [ ] Viewers can export
- [ ] Playwright: PNG and SVG downloads are produced and are non-empty
