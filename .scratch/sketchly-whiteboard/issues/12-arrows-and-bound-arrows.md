# 12: Arrows and Bound arrows

**What to build:** Editors can draw straight arrows. Dropping an arrow end on a Shape attaches it, storing the target's ID, a relative attach point and the last absolute position. The Board model works out attached ends at query time from the target's current geometry, clipped to its outline, so arrows follow Shapes moved or resized by anyone, even mid-sync. If the target doesn't exist, including when it was deleted at the same moment the arrow was attached, the end falls back to its last position and is reported as unattached; the next Commit to that arrow turns it into a free point. Dragging an end away detaches it.

**Blocked by:** 03 (Simulated network and convergence tests), 04 (Select, move, resize, delete and undo)

**Status:** ready-for-agent

- [ ] Arrow tool draws straight arrows with an arrowhead
- [ ] Dropping an end on a Shape attaches it; the arrow follows the Shape when anyone moves or resizes it
- [ ] Attached ends are drawn to the target's outline
- [ ] Dragging an end off a Shape detaches it
- [ ] Board model test: attach and delete at the same moment leaves the end at its last position, reported as unattached
- [ ] The convergence property test asserts every arrow end points at an existing Shape or is reported as unattached
