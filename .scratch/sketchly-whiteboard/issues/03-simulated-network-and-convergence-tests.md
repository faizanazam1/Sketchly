# 03: Simulated network and convergence tests

**What to build:** A simulated network that connects several Board models with no server, and generated-input tests that use it to prove convergence. Each connection can be given a delay range, drop rate, duplication and reordering, and can be disconnected and reconnected; reconnecting resyncs copies by exchanging state vectors. A settle operation delivers everything queued, and the queue can be inspected. The Conflict lab will reuse this module later.

**Blocked by:** 02 (Tracer bullet: a rectangle drawn in one tab appears in another)

**Status:** ready-for-agent

- [ ] The simulated network supports per-connection delay, drops, duplicates, reordering, disconnect/reconnect, settle and queue inspection
- [ ] A fast-check test makes random Commits across 2–5 Board models under random network conditions, settles, and asserts every copy lists identical Shapes
- [ ] A failing seed can be replayed deterministically
- [ ] Tests only use the Board model's public interface and the simulated network
