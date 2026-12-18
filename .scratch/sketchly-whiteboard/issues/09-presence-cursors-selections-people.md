# 09: Presence: names, cursors, selections, people list

**What to build:** Participants pick a display name the first time they open a Board, get an automatically assigned colour, and both are remembered in the browser and can be changed later. Through Presence (the Yjs awareness protocol), each Participant sees the others' cursors labelled with name and colour, their selections outlined in their colour, and a list of who has the Board open. Each tab is its own Participant. Cursor updates are throttled to about 30 Hz.

**Blocked by:** 04 (Select, move, resize, delete and undo)

**Status:** ready-for-agent

- [x] First visit prompts for a name; name and colour persist in the browser and can be edited
- [x] Other Participants' cursors appear labelled, in their colour, in Board coordinates (correct under different zoom levels)
- [x] Other Participants' selections are outlined in their colour
- [x] A people list shows everyone with the Board open, one entry per tab
- [x] Presence updates are throttled to about 30 Hz
- [x] Playwright: tab B sees tab A's cursor and selection

## Comments

Built: `frontend/src/presence/` (`Presence.ts` over a y-protocols `Awareness`, `identity.ts` for the name and colour in `sketchly.identity`, `PeopleList.tsx`, `NameDialog.tsx`). The provider owns the Board's `Awareness` (`WebsocketProvider.awareness`): it sends local changes as type-1 frames, applies incoming ones, resends the full local state on every connect, and removes the local state on `destroy()`. The server (`backend/src/sketchly/awareness.py`, `live.py`, `ws.py`) keeps the latest entry per client ID, relays frames, replays the current states to a new connection, and broadcasts removal for a connection's clients when it closes.

Decisions:
- Cursor and selection publishes share one leading+trailing throttle at 33 ms. Selection is not sent separately.
- A socket that drops (not `destroy`) keeps the local state; the server removes it, and the state is resent on reconnect.
- The name prompt blocks the Board until a name is saved. Renaming is from the people list.
- The e2e fixture (`frontend/e2e/fixtures.ts`) stores a default identity in every browser context, so the existing specs are unaffected.

Not done: cursors are correct under zoom only in the sense that they share the renderer's context transform with Shapes. There is no camera yet, so this is unverified. The `preview` field is typed and validated but not used (ticket 10).

