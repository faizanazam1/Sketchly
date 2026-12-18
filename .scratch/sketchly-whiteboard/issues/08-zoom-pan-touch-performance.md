# 08: Zoom, pan, touch and performance

**What to build:** Participants can zoom with the wheel or a pinch and pan with a modifier-drag or two fingers. The camera is local and never shared. Mouse, touch and pen all work through the browser's unified pointer events. The renderer redraws only the regions that changed, so drawing stays smooth on Boards with thousands of Shapes.

**Blocked by:** 02 (Tracer bullet: a rectangle drawn in one tab appears in another)

**Status:** ready-for-agent

- [x] Wheel and pinch zoom, modifier-drag and two-finger pan work
- [x] One Participant's zoom/pan doesn't affect anyone else's view
- [x] Drawing and selecting work with touch and pen
- [x] Only changed regions are redrawn
- [x] A Board with 10,000 rectangles stays responsive when moving a Shape (documented manual check with numbers)

## Comments

Implementation note (build/t08):

- Camera (`frontend/src/canvas/Camera.ts`) is local to each `BoardView`. Zoom is clamped to 0.1 to 8. Ctrl+wheel and trackpad pinch zoom about the cursor. A plain wheel pans; that is the chosen wheel behaviour. Space+drag and middle-drag pan. Two pointers pinch: a tool gesture in progress is cancelled with no Commit.
- Tools receive Board coordinates and `unitsPerPixel`, so handle reach and hit tolerance stay constant on screen. Handles and selection outlines are also constant on screen.
- Repaints are incremental: changed IDs, the gesture's IDs and the previous gesture's IDs are the only ones re-examined. Each repaint covers the union of old and new bounds, clipped to device pixels. Camera changes and resizes repaint everything.
- `BoardModel.getShapes()` is now cached (rebuilt after any change). `createShapes` makes bulk creation a single Commit. The public interface is otherwise unchanged.
- Manual check, measured with `frontend/e2e/perf.spec.ts` (Chromium, headless, 10,000 rectangles, one Shape dragged 200 px in 60 steps):
  - Drag repaint: average 0.97 to 1.56 ms over six runs after merging tickets 05 and 06 (max 6.3 to 10.2 ms). Before the merge, 0.70 to 1.16 ms. No full repaints. 13 Shapes drawn per repaint.
  - Full repaint (middle-drag pan): average 0.86 to 1.35 ms after the merge.
  - Freehand: `e2e/freehand-repaint.spec.ts` checks that a stroke drawn with the draft overlay and then dragged repaints pixel-identically to a full repaint. Removing the repaint padding and the culling slack makes it fail.
  - The first version of the incremental cache measured 3.67 ms (max 42 ms) on the drag. Its bookkeeping walked every Shape each frame; the cache fixed that.
  - The incrementally repainted canvas is pixel-identical to a full repaint after the drag.
- Test coverage: `Camera.test.ts` (Vitest, round trips, zoom about a point, clamping), `e2e/camera.spec.ts` (wheel, pan, cross-tab isolation, touch pinch, touch and pen draw and select, cancel on second finger), `e2e/perf.spec.ts`.
