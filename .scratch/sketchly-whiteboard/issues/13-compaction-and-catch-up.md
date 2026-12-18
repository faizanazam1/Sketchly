# 13: Compaction and catch-up

**What to build:** The server batches update-log writes to about once a second and flushes on shutdown. When a Board's log since its last snapshot exceeds about 500 updates, and when the last Participant leaves, the server writes the full state as a new snapshot and deletes the replaced snapshot and log entries in the same transaction. A reconnecting client receives only the updates it's missing, based on its state vector. Board size (the encoded full state) is measured and recorded with each snapshot.

**Blocked by:** 02 (Tracer bullet: a rectangle drawn in one tab appears in another)

**Status:** ready-for-agent

- [x] Updates are written in batches about once a second and flushed on shutdown
- [x] Compaction triggers after about 500 updates and when the last Participant leaves, in one transaction
- [x] Server-surface test: state after compaction and reload equals state before
- [x] Server-surface test: stored bytes shrink after compaction for an edit-heavy Board
- [x] Server-surface test: a reconnecting client receives only the missing updates
- [x] Board size is recorded on each snapshot

## Comments

Implementation note (builder, ticket 13):
- `backend/src/sketchly/live.py`: applied updates are broadcast at once and queued per Board. A background flusher appends them to `update_log` every `FLUSH_INTERVAL_SECONDS` (default 1). Shutdown (`LiveBoards.stop()` in the app lifespan) flushes everything.
- Compaction (`save_snapshot` in `boards_repo.py`, one transaction): upsert the snapshot, set `snapshots.size_bytes` and `boards.size_bytes`, delete log rows with `seq <= last_seq`. It runs when the log since the last snapshot exceeds `COMPACTION_THRESHOLD` (default 500) and when the last Participant leaves. Every database write for a Board happens under that Board's lock; the snapshot is taken only after the pending batch is written.
- Last-leave race: the final save runs as a task. A join during it is counted as a Participant, so it reuses the live copy. The copy is dropped only when it has no Participants and no pending updates. A copy whose load failed is never snapshotted.
- Board size is `len(doc.get_update())`, exposed as `LiveBoard.size_bytes()`.
- Tests: `backend/tests/test_compaction.py` (flush, compaction threshold, last-leave snapshot, join during final save, stop flush); `frontend/tests/server/compaction.test.ts` (uses a raw sync client to measure the sync step 2 frame).
- Decision: the first criterion is checked by comparing Shapes and their order, not by `fingerprint()`. After undo-heavy editing, `fingerprint()` differs between the live copy and a copy rebuilt from the individual updates, even with no server involved. The two fresh copies loaded after a restart agree on `fingerprint()`. This is a Board model property, not a compaction one.

