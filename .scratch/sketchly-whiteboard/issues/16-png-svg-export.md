# 16: PNG and SVG export

**What to build:** Any Participant, including Viewers and Participants on a Locked Board, can export the selected Shapes, or the whole Board if nothing is selected, as PNG or SVG, built from Board model queries. Options: background on or transparent, and 1× or 2× scale for PNG. Every Shape kind exports, including freehand strokes, text, sticky notes and Bound arrows.

**Blocked by:** 05 (Ellipse, styling and stacking order), 06 (Freehand strokes), 07 (Text and sticky notes), 12 (Arrows and Bound arrows)

**Status:** ready-for-agent

- [x] Export produces SVG directly from Shapes and PNG from an offscreen canvas
- [x] Selection-only export when something is selected; whole Board otherwise
- [x] Background and transparency options work; PNG exports at 1× and 2×
- [x] Viewers can export
- [x] Playwright: PNG and SVG downloads are produced and are non-empty

## Comments

- Built `frontend/src/export/` (`exportBoard`, `boardToSvg`, `renderPng`, `downloadBlob`) and `frontend/src/ui/ExportMenu.tsx` (on the Board page, not gated by role).
- The per-kind drawing moved out of `canvas/Renderer.ts` into `canvas/paint.ts` (`paintShape` and friends) so the screen and the PNG use one code path. Overlays stay in the Renderer.
- SVG wrapping measures text with the browser canvas, so it wraps as the Board does. Without a canvas (tests), it assumes 0.6 em per glyph.
- PNG is drawn on a detached `<canvas>` (not `OffscreenCanvas`) and encoded with `toBlob`. It fails with a message above the browser's canvas limits.
- Decisions: background is on by default; the export covers the selection only when Shapes are selected, and the whole Board otherwise.
