# 20: Conflict lab page

**What to build:** A public /lab page that needs no Board or server. It shows 2–5 simulated Participants side by side, each a Board model with its own copy rendered by the real renderer and fully interactive. They're connected by the simulated network, with controls for delay, drop rate, reordering and disconnecting each one. A "random edits" button generates conflicting Commits, a "settle" button delivers everything queued, a panel shows the queued messages, and a live indicator compares a fingerprint of each copy's encoded state to show whether they've converged.

**Blocked by:** 03 (Simulated network and convergence tests), 04 (Select, move, resize, delete and undo)

**Status:** ready-for-agent

- [x] /lab loads without creating a Board or contacting the server
- [x] 2–5 simulated Participants can be shown, each interactive with the real tools
- [x] Network controls change behaviour visibly (delays, drops, reordering, disconnects)
- [x] "Random edits" and "settle" work; after settle the indicator shows all fingerprints equal
- [x] Queued messages are visible

## Comments

Implementation note (builder, branch build/t20):

- `frontend/src/lab/LabController.ts` is the pure lab logic (no DOM, no React): 2 to 5 Participants (BoardModels) on one SimulatedNetwork, network settings applied to every link, per-Participant connect/disconnect (a pair is up only while both ends are online), random edits, settle, and an immutable snapshot with per-copy fingerprints, Shape counts, the queue and a `converged` flag.
- `frontend/src/lab/randomEdit.ts` makes one random Commit (create, move, resize, recolour, delete, or undo) through BoardModel's public commands. Most edits target the first few Shapes, so they conflict.
- `frontend/src/pages/LabPage.tsx` and `frontend/src/lab/ParticipantPanel.tsx` render the page. Each panel holds one BoardView and one Toolbar. The page drives simulated time from requestAnimationFrame, clamped to 250 ms per frame.
- Only `Toolbar` changed outside the lab: it takes an optional `keyboard` flag (default true). The lab passes true only for the focused panel, so shortcuts act on that panel alone. `BoardView` is unchanged.
- Settle does not reconnect anyone. The page shows a hint when a Participant is disconnected.
- Tests: `src/lab/LabController.test.ts` (Vitest, including a fast-check property across seeds, counts and hostile networks), and `e2e/lab.spec.ts` (no requests or WebSockets leave the frontend host, convergence, a delayed rectangle in the queue, focused-panel shortcuts, disconnect and reconnect).
