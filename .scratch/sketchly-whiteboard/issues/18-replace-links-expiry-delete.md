# 18: Replace links, link expiry, delete Board

**What to build:** From the Owner menu, the Owner can replace the Edit link or the View link (the old secret stops working at once and its sessions are disconnected with a reason, and the new link is shown), set an expiry of never, 1, 7 or 30 days on each link separately (checked on connect, with a background check about once a minute disconnecting sessions whose link has expired), and delete the Board after confirmation (everything is removed, all sessions are disconnected with the "deleted" reason, and those Participants see the "doesn't exist" page).

**Blocked by:** 17 (Owner link, lock and unlock)

**Status:** ready-for-agent

- [ ] Server-surface test: after replacing a link, the old secret is refused and its live sessions are disconnected with a "link replaced" reason
- [ ] Server-surface test: an expired link is refused on connect, and live sessions are disconnected by the background check
- [ ] Server-surface test: deleting removes the Board, snapshots and log, and disconnects all sessions with a "deleted" reason
- [ ] Each disconnect reason is shown to the Participant in plain words
- [ ] Delete requires confirmation in the Owner menu
