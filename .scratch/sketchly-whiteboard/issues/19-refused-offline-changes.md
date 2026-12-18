# 19: Handling refused offline changes

**What to build:** When the server refuses a Participant's changes (Board locked, link replaced, link expired, Board deleted, Board over the size limit), the client stops sending, shows a notice with the reason, and offers "Download my version" as PNG or SVG from the local copy. Afterwards it discards the local copy and resyncs from the server, or, for a deleted Board, removes the local copy and shows the "doesn't exist" page. Refused changes can never reappear later, for example after an unlock.

**Blocked by:** 14 (Limits), 15 (Offline copy and cold starts), 16 (PNG and SVG export), 18 (Replace links, link expiry, delete Board)

**Status:** ready-for-agent

- [x] Each refusal reason produces a notice naming it
- [x] "Download my version" exports the local copy as PNG or SVG before reset
- [x] After the notice, the local copy matches the server's copy, or is removed for a deleted Board
- [x] Playwright: edit offline, Owner locks meanwhile, reconnect: notice shown, download works, offline edits are gone, and stay gone after the Owner unlocks

## Comments

Implemented in `frontend/`:
- `sync/WebsocketProvider.ts`: the first `refused` freezes the provider (`freeze()`, `frozen`). It stops sending local changes, ignores sync messages and does not reconnect. Control messages still arrive, so lock state stays current.
- `sync/useBoardConnection.ts`: refusal state, `discardLocalChanges()` (one bootstrap effect, re-run after `localCopy.clearData`), and disconnect handling that closes the copy before removing it.
- `sync/localCopy.ts`: `clearData` empties the Board's stores in place. Deleting the database would wait for other tabs of the same browser.
- `sync/refusal.ts` (wording), `ui/MyVersion.tsx` (refused notice and "Download my version" buttons), `pages/BoardPage.tsx` (notices, read-only while refused).
- Decision: a refused tab stays connected (control messages only) rather than disconnecting. A disconnected Owner tab would show a stale lock state after unlocking.
- Decision: the too-large wording keeps "over its size limit" so the limits spec still reads the same.

