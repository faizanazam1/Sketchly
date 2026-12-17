# 15: Offline copy and cold starts

**What to build:** Every Board the browser opens is kept locally with y-indexeddb, along with the link secret used. Editors can keep drawing while offline; their edits survive a reload or a closed tab and merge with everyone else's on reconnect. A banner shows connected, connecting or offline. Reopening a Board with a local copy renders it instantly while the server wakes; opening one with no local copy shows a "waking up the server" screen that polls the health endpoint and moves on once it responds. A heartbeat runs while a Board is open.

**Blocked by:** 02 (Tracer bullet: a rectangle drawn in one tab appears in another)

**Status:** ready-for-agent

- [ ] Playwright: edits made offline survive a reload and appear in another tab after reconnecting
- [ ] Connection status banner shows connected, connecting and offline
- [ ] A Board with a local copy renders immediately before the server responds
- [ ] With no local copy and no server response, the waking-up screen shows and moves on automatically
- [ ] A heartbeat keeps the connection alive and detects dead connections
