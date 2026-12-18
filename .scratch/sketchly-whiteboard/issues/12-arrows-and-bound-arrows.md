# 12: Arrows and Bound arrows

**What to build:** Editors can draw straight arrows. Dropping an arrow end on a Shape attaches it, storing the target's ID, a relative attach point and the last absolute position. The Board model works out attached ends at query time from the target's current geometry, clipped to its outline, so arrows follow Shapes moved or resized by anyone, even mid-sync. If the target doesn't exist, including when it was deleted at the same moment the arrow was attached, the end falls back to its last position and is reported as unattached; the next Commit to that arrow turns it into a free point. Dragging an end away detaches it.

**Blocked by:** 03 (Simulated network and convergence tests), 04 (Select, move, resize, delete and undo)

**Status:** ready-for-agent

- [x] Arrow tool draws straight arrows with an arrowhead
- [x] Dropping an end on a Shape attaches it; the arrow follows the Shape when anyone moves or resizes it
- [x] Attached ends are drawn to the target's outline
- [x] Dragging an end off a Shape detaches it
- [x] Board model test: attach and delete at the same moment leaves the end at its last position, reported as unattached
- [x] The convergence property test asserts every arrow end points at an existing Shape or is reported as unattached

## Comments

Implementation note (builder t12):
- Stored ends are one key each (`start`, `end`), holding `{type:'free',x,y}` or `{type:'bound',shapeId,ax,ay,x,y}`. The arrow's stored box is the bounding box of its stored positions. Queries return resolved ends and the box of the drawn ends. Pure geometry is in `board/arrows.ts`.
- Clipping: a bound end leaves its target's outline along the line between the two attach points (ellipse uses the ellipse; other kinds use the box).
- Moving or resizing an arrow detaches its bound ends at their drawn positions, unless the target moves in the same Commit (then the binding stays).
- A Commit to a target refreshes the stored last position of bindings to it, in the same transaction. Arrows cannot be bound targets; a binding to an arrow reads as unattached.
- Any Commit touching an arrow (style, stacking, transform, setArrowEnd) turns its dangling bindings into free points at their last position.
- A Shape change also reports the arrows bound to it as changed (for dirty-region repaint).
- Tests: `board/arrows.test.ts`, convergence ops `createArrow`/`setArrowEnd`, `e2e/arrows.spec.ts`. The end-handle drag has no UI test yet.

