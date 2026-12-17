# 13: Compaction and catch-up

**What to build:** The server batches update-log writes to about once a second and flushes on shutdown. When a Board's log since its last snapshot exceeds about 500 updates, and when the last Participant leaves, the server writes the full state as a new snapshot and deletes the replaced snapshot and log entries in the same transaction. A reconnecting client receives only the updates it's missing, based on its state vector. Board size (the encoded full state) is measured and recorded with each snapshot.

**Blocked by:** 02 (Tracer bullet: a rectangle drawn in one tab appears in another)

**Status:** ready-for-agent

- [ ] Updates are written in batches about once a second and flushed on shutdown
- [ ] Compaction triggers after about 500 updates and when the last Participant leaves, in one transaction
- [ ] Server-surface test: state after compaction and reload equals state before
- [ ] Server-surface test: stored bytes shrink after compaction for an edit-heavy Board
- [ ] Server-surface test: a reconnecting client receives only the missing updates
- [ ] Board size is recorded on each snapshot
