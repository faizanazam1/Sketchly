# 11: View link and Viewers

**What to build:** Opening a Board through its View link makes the Participant a Viewer. After authentication the server sends a session message carrying the role (and later the lock state and size status). The server refuses every update from a Viewer and tells the sender. Viewers see the Board live, appear in Presence with a "viewing" badge, and have editing tools disabled with the reason shown. The creator can copy both the Edit and the View link.

**Blocked by:** 09 (Presence: names, cursors, selections, people list)

**Status:** ready-for-agent

- [x] The View link opens the Board read-only; editing tools are disabled with a visible reason
- [x] Server-surface test: updates sent on a View connection are refused and reported, and never reach other Participants or storage
- [x] Viewers show in the people list and with cursors, marked "viewing"
- [x] The session message after authentication carries the role
- [x] Edit and View links can be copied from the Board

## Comments

- Server: the viewer refusal (`ws.py`) covers every update, including a Viewer's sync step 2 with local-only content. Refused updates are not applied, broadcast or logged. Awareness from Viewers is relayed. `frontend/tests/server/viewer.test.ts` checks this, including after a restart.
- Read-only: `BoardView.setReadOnlyReason(reason | null)` is the single switch. While a reason is set, only select is active, and every write command (undo, redo, delete, style, stacking, text editing, tool shortcuts) is ignored. `ToolContext.readOnly` makes the select tool select without moving, resizing or starting a Commit. The page sets the reason from the role (`VIEWER_READ_ONLY_REASON`). Locked and over-size reasons will use the same hook.
- Role: the session message gives the role. The role is also remembered per link in the local copy registry, so a Viewer stays read-only offline before the session arrives.
- Refused: a `refused` control message is shown as an alert (`refusal-notice`). Nothing is reset. Ticket 19 owns the reset flow.
- Links: `recordLinkSecrets` (called on create) stores the Edit and View secrets under each of the Board's three secrets, so the creator's copy buttons survive a reload. `CopyLinks` offers only what the session's role allows: an Editor copies its Edit link, a Viewer its View link, and the creator both. The Owner link is never offered here.
- Presence: Viewers get a `viewing` badge in the people list and "(viewing)" beside their cursor.
- Tests: `src/tools/readOnly.test.ts`, `src/canvas/remoteLabel.test.ts`, `tests/server/viewer.test.ts`, `e2e/viewer.spec.ts`.
