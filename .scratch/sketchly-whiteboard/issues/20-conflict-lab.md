# 20: Conflict lab page

**What to build:** A public /lab page that needs no Board or server. It shows 2–5 simulated Participants side by side, each a Board model with its own copy rendered by the real renderer and fully interactive. They're connected by the simulated network, with controls for delay, drop rate, reordering and disconnecting each one. A "random edits" button generates conflicting Commits, a "settle" button delivers everything queued, a panel shows the queued messages, and a live indicator compares a fingerprint of each copy's encoded state to show whether they've converged.

**Blocked by:** 03 (Simulated network and convergence tests), 04 (Select, move, resize, delete and undo)

**Status:** ready-for-agent

- [ ] /lab loads without creating a Board or contacting the server
- [ ] 2–5 simulated Participants can be shown, each interactive with the real tools
- [ ] Network controls change behaviour visibly (delays, drops, reordering, disconnects)
- [ ] "Random edits" and "settle" work; after settle the indicator shows all fingerprints equal
- [ ] Queued messages are visible
