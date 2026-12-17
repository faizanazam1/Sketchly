# 03: Simulated network and convergence tests

**What to build:** A simulated network that connects several Board models with no server, and generated-input tests that use it to prove convergence. Each connection can be given a delay range, drop rate, duplication and reordering, and can be disconnected and reconnected; reconnecting resyncs copies by exchanging state vectors. A settle operation delivers everything queued, and the queue can be inspected. The Conflict lab will reuse this module later.

**Blocked by:** 02 (Tracer bullet: a rectangle drawn in one tab appears in another)

**Status:** ready-for-agent

- [x] The simulated network supports per-connection delay, drops, duplicates, reordering, disconnect/reconnect, settle and queue inspection
- [x] A fast-check test makes random Commits across 2–5 Board models under random network conditions, settles, and asserts every copy lists identical Shapes
- [x] A failing seed can be replayed deterministically
- [x] Tests only use the Board model's public interface and the simulated network

## Comments

Built `frontend/src/sync/SimulatedNetwork.ts` (no server, simulated clock, injected PRNG), its unit tests, and `frontend/src/board/convergence.test.ts` (fast-check property), plus `frontend/src/testing/random.ts` (seeded PRNG and replayable UUIDs).

Decisions:
- Links are per DIRECTED pair (`from -> to`) with their own delay range, drop rate, duplicate rate, reorder flag and connected flag. `disconnect`/`reconnect` act on both directions of a pair. Connectivity is not part of `setLink`.
- A link with `reorder: false` keeps send order by clamping delivery times. Yjs holds back an update until its earlier updates arrive, so reordered delivery is visible in the queue but not in the copy.
- Disconnecting a pair discards its queued messages. Sends on a disconnected link are never queued. Loss is permanent. Recovery comes from resync.
- Resync is the y-protocols handshake: step1 carries a state vector, step2 carries the missing update. Both go through the lossy queue. `reconnect` and `resync()` send step1s.
- `settle()` delivers all queued messages, then runs an exact, lossless two-way sync for every connected pair, repeated once per peer. Disconnected pairs are untouched.
- Updates applied by the network carry their own origin, so they are not echoed back.
- The property test has two checks. First, after healing the links, reconnecting everyone and draining the queue through the sync messages, all copies must match. Second, `settle()` must also leave them matching. The first check is what catches a broken resync; `settle()` alone hides one.
- Replay: `CONVERGENCE_SEED` and `CONVERGENCE_PATH` take the `{ seed, path }` printed on failure, and `CONVERGENCE_RUNS` sets the run count (default 100, about 0.15 s). Shape IDs come from a seeded source, so replays are exact.
- Verified by mutation: removing the resync on reconnect makes the property fail, and the printed seed and path reproduce the failure.
- Operation extension point: `BOARD_OP_ARBITRARIES` and `applyBoardOp` in `convergence.test.ts`.
