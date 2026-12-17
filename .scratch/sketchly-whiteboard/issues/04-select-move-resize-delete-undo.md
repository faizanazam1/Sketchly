# 04: Select, move, resize, delete and undo

**What to build:** Editors can click to select a Shape, shift-click or drag a selection box to select several, drag to move them, resize with handles, and delete with a key or button. Gestures change the Board only once, on pointer release, so each action is a single Commit and one undo step, including moving several Shapes at once. Undo and redo cover only the Participant's own Commits. Delete wins: a Commit to a Shape someone else has deleted is dropped, never re-creating it, and undo never brings back a Shape someone else deleted. Different-property edits to the same Shape by different Participants both survive.

**Blocked by:** 02 (Tracer bullet: a rectangle drawn in one tab appears in another)

**Status:** ready-for-agent

- [x] Click, shift-click and box selection work; selected Shapes show handles
- [x] Moving and resizing write to the Board once, on release; moving several Shapes is one undo step
- [x] Delete removes the selected Shapes
- [x] Undo/redo affect only this Participant's Commits; a Shape deleted by someone else stays deleted after undo
- [x] Example tests at the Board model seam: concurrent recolour and move both survive; a drag released after a concurrent delete is dropped
- [ ] The convergence property test also asserts no Shape deleted by anyone reappears, and that undo touches only the undoing Participant's Commits
- [x] Playwright: a move in tab A shows in tab B

## Comments

Implementation note (builder, ticket 04):
- Board model (`frontend/src/board/BoardModel.ts`): `transformShapes`, `updateShapes`, `deleteShapes`, `shapesAtPoint`, `shapesInRect`. Each is one transaction (one Commit). Transforms, updates and deletes for absent Shapes are dropped.
- Delete tombstones: each delete also writes a key `<id>|<random>` to a `deletions` map. Undo tracks both maps, so undoing a delete removes its own tombstone. After any change, a Shape that still has a tombstone is removed again (untracked). Without this, undoing your own delete re-created a Shape that another Participant had also deleted concurrently (Yjs cannot tell the two deletes apart once merged).
- Hit test: a point hits a Shape when inside its box plus 4 Board units. Box selection selects Shapes whose box overlaps the marquee (touching edges do not count). Topmost first for clicks.
- Tools: `frontend/src/tools/registry.ts` lists the tools (`select`, `rectangle`). Gestures return a local overlay and commit once on release. Selection is local (`tools/selection.ts`).
- Multi-select resize: the selection bounding box has 8 handles and all selected Shapes scale proportionally within it.
- Shift-click toggles a Shape in the selection; a press and release on an already-selected Shape without movement narrows the selection to it.
- Tests: Board model (`BoardModel.test.ts`), handle geometry (`canvas/handles.test.ts`), Playwright (`e2e/board.spec.ts`: move, delete, box selection with shift-click, resize, undo).
- Not done: the convergence-property criteria (no resurrected Shape, undo touching only own Commits in generated runs) are left unticked for the lead, to be added with the ticket 03 convergence test.
- Caveat: `fingerprint()` compares encoded bytes. Two copies can hold identical Shapes and state vectors but encode differently (verified after moves and undos), so byte fingerprints can report false divergence. The convergence tests should compare decoded state, or the fingerprint should be made canonical.
