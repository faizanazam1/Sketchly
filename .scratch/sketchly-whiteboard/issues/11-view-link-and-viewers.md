# 11: View link and Viewers

**What to build:** Opening a Board through its View link makes the Participant a Viewer. After authentication the server sends a session message carrying the role (and later the lock state and size status). The server refuses every update from a Viewer and tells the sender. Viewers see the Board live, appear in Presence with a "viewing" badge, and have editing tools disabled with the reason shown. The creator can copy both the Edit and the View link.

**Blocked by:** 09 (Presence: names, cursors, selections, people list)

**Status:** ready-for-agent

- [ ] The View link opens the Board read-only; editing tools are disabled with a visible reason
- [ ] Server-surface test: updates sent on a View connection are refused and reported, and never reach other Participants or storage
- [ ] Viewers show in the people list and with cursors, marked "viewing"
- [ ] The session message after authentication carries the role
- [ ] Edit and View links can be copied from the Board
