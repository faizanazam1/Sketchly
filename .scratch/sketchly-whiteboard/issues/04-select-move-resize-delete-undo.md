# 04: Select, move, resize, delete and undo

**What to build:** Editors can click to select a Shape, shift-click or drag a selection box to select several, drag to move them, resize with handles, and delete with a key or button. Gestures change the Board only once, on pointer release, so each action is a single Commit and one undo step, including moving several Shapes at once. Undo and redo cover only the Participant's own Commits. Delete wins: a Commit to a Shape someone else has deleted is dropped, never re-creating it, and undo never brings back a Shape someone else deleted. Different-property edits to the same Shape by different Participants both survive.

**Blocked by:** 02 (Tracer bullet: a rectangle drawn in one tab appears in another)

**Status:** ready-for-agent

- [ ] Click, shift-click and box selection work; selected Shapes show handles
- [ ] Moving and resizing write to the Board once, on release; moving several Shapes is one undo step
- [ ] Delete removes the selected Shapes
- [ ] Undo/redo affect only this Participant's Commits; a Shape deleted by someone else stays deleted after undo
- [ ] Example tests at the Board model seam: concurrent recolour and move both survive; a drag released after a concurrent delete is dropped
- [ ] The convergence property test also asserts no Shape deleted by anyone reappears, and that undo touches only the undoing Participant's Commits
- [ ] Playwright: a move in tab A shows in tab B
