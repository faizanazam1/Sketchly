# 18: Replace links, link expiry, delete Board

**What to build:** From the Owner menu, the Owner can replace the Edit link or the View link (the old secret stops working at once and its sessions are disconnected with a reason, and the new link is shown), set an expiry of never, 1, 7 or 30 days on each link separately (checked on connect, with a background check about once a minute disconnecting sessions whose link has expired), and delete the Board after confirmation (everything is removed, all sessions are disconnected with the "deleted" reason, and those Participants see the "doesn't exist" page).

**Blocked by:** 17 (Owner link, lock and unlock)

**Status:** ready-for-agent

- [x] Server-surface test: after replacing a link, the old secret is refused and its live sessions are disconnected with a "link replaced" reason
- [x] Server-surface test: an expired link is refused on connect, and live sessions are disconnected by the background check
- [x] Server-surface test: deleting removes the Board, snapshots and log, and disconnects all sessions with a "deleted" reason
- [x] Each disconnect reason is shown to the Participant in plain words
- [x] Delete requires confirmation in the Owner menu

## Comments

- Built: Owner endpoints for replace, expiry, settings and delete in `backend/src/sketchly/owner.py`; disconnects, expiry and the delete guard in `live.py` and `ws.py`; client handling in `frontend/src/sync/disconnect.ts` and `useBoardConnection.ts`; the Owner menu in `ui/OwnerMenu.tsx`. Protocol and decisions are in `docs/implementation.md` (ticket 18 section).
- Each connection records the link it authenticated with, so replacing one link disconnects only its sessions. Replace and delete write to Postgres first and then look for connections. A connection re-checks its secret after joining, which closes the race between a join and a replace or delete.
- Delete marks the live copy as deleted under its lock before the rows go. A deleted copy is never written again, so a pending flush cannot recreate the Board.
- The Owner's own tab moves to the new link when it was using the replaced one. The replacement is kept in the page state, so the new link is still shown.
- Board page layout: the fixed-height bar and the overlays keep the canvas still while the Owner menu, Copy links and status appear after connect. The bar's height is fixed, and the canvas view is created in a layout effect, so the toolbar and the canvas appear in the same frame.
- Decisions: the delete confirmation is a button, not a typed word. Expiry uses the database clock (`now()`), so tests that move time write `*_expires_at` directly into Postgres.
