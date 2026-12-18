# 15: Offline copy and cold starts

**What to build:** Every Board the browser opens is kept locally with y-indexeddb, along with the link secret used. Editors can keep drawing while offline; their edits survive a reload or a closed tab and merge with everyone else's on reconnect. A banner shows connected, connecting or offline. Reopening a Board with a local copy renders it instantly while the server wakes; opening one with no local copy shows a "waking up the server" screen that polls the health endpoint and moves on once it responds. A heartbeat runs while a Board is open.

**Blocked by:** 02 (Tracer bullet: a rectangle drawn in one tab appears in another)

**Status:** ready-for-agent

- [x] Playwright: edits made offline survive a reload and appear in another tab after reconnecting
- [x] Connection status banner shows connected, connecting and offline
- [x] A Board with a local copy renders immediately before the server responds
- [x] With no local copy and no server response, the waking-up screen shows and moves on automatically
- [x] A heartbeat keeps the connection alive and detects dead connections

## Comments
Built: `sync/localCopy.ts` (IndexedDB per Board, keyed by sha256 of the link secret, plus registry), `sync/useBoardConnection.ts`
(bootstrap: local copy renders at once, otherwise waking screen polling `/api/health` every 2 s with a 3 s request timeout),
`sync/ConnectionBanner.tsx`, `pages/WakingUpScreen.tsx`, heartbeat in `sync/WebsocketProvider.ts` (ping every 20 s, 10 s timeout,
closes with 4000 and reconnects). HomePage records the Owner secret. The provider reports `connecting` while opening a socket.
Decisions: "has a local copy" means the boardId has been seen from a session, so a creator whose server never woke still shows the
waking screen. The browser's `navigator.onLine` is combined with the socket status, so the banner shows offline at once.
Known limit: y-indexeddb commits each update asynchronously, so a reload within a few milliseconds of an edit can lose it. The
offline e2e test waits 500 ms before reloading. The pagehide flush was tried and removed because it did not help.
Playwright controls the network with `page.routeWebSocket` (reject / hold / open) and `page.route` on `/api/**`, not `setOffline`,
because `setOffline` does not cut an open WebSocket in Chromium and would block the Vite dev server on reload.
Crypto: `crypto.subtle` exists only in secure contexts. Serving the app over plain http on a non-localhost host will break Board opening.
