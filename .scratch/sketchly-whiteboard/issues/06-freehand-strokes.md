# 06: Freehand strokes

**What to build:** Editors can draw smooth freehand strokes that respond to pen pressure where available, drawn with perfect-freehand. Points are rounded and saved as one value, once, on pointer release, and never edited afterwards.

**Blocked by:** 02 (Tracer bullet: a rectangle drawn in one tab appears in another)

**Status:** ready-for-agent

- [x] Freehand tool draws smooth strokes; pen pressure changes thickness where the device reports it
- [x] A stroke is one Commit on release and one undo step
- [x] Stored points are rounded and include pressure
- [x] Strokes sync to other tabs and survive reload

## Comments

Built by builder t06.

- Freehand is the `P` shortcut (`D` left free). `frontend/src/tools/freehandTool.ts` keeps points locally while the pointer is down and makes one `createShape` Commit on release. A press with no extent (under 1 Board unit) commits nothing.
- Pointer samples now carry `pressure` (pen: `event.pressure`; mouse and touch: constant 0.5). `BoardView` reads `getCoalescedEvents()` when available. `Gesture.move`/`release` take a `PointerSample`, and `Overlay.stroke` holds the in-progress draft.
- Stored layout (`board/freehand.ts`): `points` are `[x, y, pressure]`, relative to the Shape's x and y, rounded to 0.01 (pressure too, clamped to 0..1). The stored points always start at (0, 0), so the box is their extent. Points are never rewritten.
- Resize: the points are scaled at render and hit-test time from their own extent to the current width and height. A straight vertical or horizontal stroke has no extent on one axis, so that axis is not scaled.
- Move changes x and y only. Hit test: distance to the polyline within half the stroke diameter plus the usual tolerance. Marquee uses the box.
- Rendering: `canvas/strokes.ts` builds a `perfect-freehand` outline (`size = 3 x strokeWidth`) as a `Path2D`, filled with the stroke colour. Pressure is simulated when all points have the same pressure, so mouse strokes look natural and pen strokes with varied pressure use the device's pressure.
- Malformed stored points are skipped on read. A stroke with no valid points is skipped.
- Tests: `frontend/src/canvas/strokes.test.ts` (outline is wider at higher pressure), `frontend/src/board/freehand.test.ts` (rounding, pressure clamp, one undo step, malformed points, sync, move/resize, hit test), a `createFreehand` op in `convergence.test.ts`, and `frontend/e2e/freehand.spec.ts` (two tabs and reload).
- Pen pressure is verified without a real pen. The e2e test sends pen input through CDP `Input.dispatchMouseEvent` (`pointerType: 'pen'`, `force` 0.1 to 0.9), so the app sees genuine pen events, and the stored points carry those pressures. `strokes.test.ts` checks that the outline is wider where pressure is higher.
- A pen reports pressure 0 on pointer up, so the release point keeps the pressure of the last drawn point. Otherwise every stroke would taper to nothing at its end.
