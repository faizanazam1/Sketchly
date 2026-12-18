# 17: Owner link, lock and unlock

**What to build:** When a Board is created, the Owner link is shown once with a prompt to bookmark it, and the Owner secret is remembered in the creating browser. Whenever the browser holds the Owner secret for a Board, an Owner menu appears. Owner actions are HTTP endpoints authorised by the Owner secret. The first is lock and unlock: a Locked Board refuses every change from everyone, the Owner included; all connected tabs are told immediately, and show a locked indicator with editing tools disabled, while Presence and export keep working.

**Blocked by:** 11 (View link and Viewers)

**Status:** ready-for-agent

- [x] Creation shows the Owner link once; the Owner menu appears in the creating browser and when opening the Owner link
- [x] Owner endpoints reject requests without a valid Owner secret
- [x] Server-surface test: updates to a Locked Board are refused for every role and reported
- [x] Locking and unlocking are pushed to all connected tabs immediately
- [x] Locked indicator shows; editing tools are disabled; cursors and export still work
- [x] Playwright: Owner locks in tab A, tab B's tools disable

## Comments

- Owner endpoints: `backend/src/sketchly/owner.py`, Bearer header auth (401 when missing or malformed, 404 for any other secret). Protocol and decisions are in `docs/implementation.md` (ticket 17 section).
- Lock state lives on the live Board, changed under its lock after the DB write. The session message reads the live flag after join. A lock is pushed to every tab. The `locked` refusal runs before the Viewer check, so a Viewer on a Locked Board gets reason `locked`.
- The Owner dialog is inline (not a modal) and is shown once. A reload drops the one-time history state, so the dialog does not return.
- "Cursors still work" is covered by the server-surface test that awareness is relayed on a Locked Board, not by a Playwright check.
