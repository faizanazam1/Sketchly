# 14: Limits

**What to build:** Protect the single free server and Neon's 1 GB. A Board whose encoded size would exceed 40 MB refuses further changes: the sender is told, and every Participant sees a banner that the Board is full and read-only. Creating a new Board is refused once the database passes about 800 MB (size reading cached briefly), with a clear message on the home page. A Board accepts at most 10 concurrent Participants (Editors and Viewers); the 11th connection gets a "This Board is full" screen.

**Blocked by:** 11 (View link and Viewers), 13 (Compaction and catch-up)

**Status:** ready-for-agent

- [ ] Server-surface test: an update that would push a Board past 40 MB is refused and reported; the session message reports the size status
- [ ] Participants on a Board at the limit see a read-only banner and disabled tools
- [ ] Server-surface test: Board creation is refused above the database size threshold (threshold configurable for testing)
- [ ] Server-surface test: the 11th concurrent connection is refused
- [ ] Playwright: the 11th tab shows "This Board is full"
