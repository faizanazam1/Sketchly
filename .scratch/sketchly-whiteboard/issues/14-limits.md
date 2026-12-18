# 14: Limits

**What to build:** Protect the single free server and Neon's 1 GB. A Board whose encoded size would exceed 40 MB refuses further changes: the sender is told, and every Participant sees a banner that the Board is full and read-only. Creating a new Board is refused once the database passes about 800 MB (size reading cached briefly), with a clear message on the home page. A Board accepts at most 10 concurrent Participants (Editors and Viewers); the 11th connection gets a "This Board is full" screen.

**Blocked by:** 11 (View link and Viewers), 13 (Compaction and catch-up)

**Status:** ready-for-agent

- [x] Server-surface test: an update that would push a Board past 40 MB is refused and reported; the session message reports the size status
- [x] Participants on a Board at the limit see a read-only banner and disabled tools
- [x] Server-surface test: Board creation is refused above the database size threshold (threshold configurable for testing)
- [x] Server-surface test: the 11th concurrent connection is refused
- [x] Playwright: the 11th tab shows "This Board is full"

## Comments

Built as specified; decisions made by the builder:

- Size is checked on the Board's live copy (`LiveBoard.try_apply`). Each update is decided by a size estimate (exact at load and at each snapshot, grown by each update's length) while the Board is below 90% of its limit. Near the limit the exact size is measured by applying the update to a copy, so a refused update never touches the live copy. A Board is over its limit at or above the limit; a Board at the limit reports `overLimit` on connect and to every connection when it crosses.
- The 11th connection is closed with 4409 before the session message. The check and the add happen before any await in `LiveBoards.join`.
- Creation uses a cached `pg_database_size` reading (`storage.py`). The 503 body is `{"error":"storage_full"}`.
- Over-limit read-only reason takes precedence over the Viewer reason. Its text says "40 MB" as the ticket specifies, even though the limit is configurable.
- Not done here: the reset flow for a full Board (ticket 19). The browser test for the over-limit state injects the `overLimit` control message through a routed socket; the server side is covered by `frontend/tests/server/limits.test.ts` and `backend/tests/test_limits.py`.
