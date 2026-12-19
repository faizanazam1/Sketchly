"""Registry of live Boards: one pycrdt Doc per open Board, shared by its connections.

A live copy is loaded from Postgres (snapshot plus log) on the first join and dropped
when the last Participant leaves. Applied updates are broadcast at once and queued on the
Board's pending list; a background flusher appends them to the update log about once a
second, and shutdown flushes everything. When the log since the last snapshot grows past
the compaction threshold, and when the last Participant leaves, the full state is written
as the new snapshot and the log entries it covers are deleted in the same transaction.

Ordering: every database write for a Board happens under that Board's lock, and the
snapshot is only taken after the pending batch has been written, so the snapshot always
covers exactly the log rows up to `last_seq` (plus, at worst, updates that are still
pending, which Yjs applies idempotently).
"""

import asyncio
import contextlib
import json
import logging
import uuid
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from psycopg_pool import AsyncConnectionPool
from pycrdt import Doc

from sketchly import awareness, boards_repo
from sketchly.boards_repo import ReplaceableLink
from sketchly.config import (
    DEFAULT_EXPIRY_CHECK_SECONDS,
    DEFAULT_MAX_BOARD_BYTES,
    DEFAULT_MAX_PARTICIPANTS,
)

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class CloseFrame:
    """Tells a connection's sender to close the socket with `code`, after earlier frames."""

    code: int


# Outgoing frames: bytes are binary y-protocols messages, str is a JSON control message,
# and CloseFrame closes the socket.
Frame = bytes | str | CloseFrame

# Updates are size-checked with the cheap estimate while the Board is below this fraction of its
# limit; within the rest of the limit the exact size is measured (see LiveBoard.try_apply).
NEAR_LIMIT_FRACTION = 0.1

# Close codes for disconnects the server makes (see docs/implementation.md).
CLOSE_LINK_REPLACED = 4410
CLOSE_LINK_EXPIRED = 4411
CLOSE_BOARD_DELETED = 4412
CLOSE_REMOVED = 4413


class BoardFull(Exception):
    """A join was refused because the Board already has its maximum number of Participants."""


class BoardMissing(Exception):
    """A join was refused because the Board does not exist (it was deleted)."""


class ParticipantMissing(Exception):
    """No connection on the live Board has announced that awareness client ID."""


class ParticipantIsOwner(Exception):
    """The Owner's own connections cannot be removed."""


@dataclass(eq=False)
class Participant:
    """One WebSocket connection on one Board, with its outgoing queue."""

    role: str
    owner: bool
    # The link the connection authenticated with: "edit", "view" or "owner".
    link: str
    # The random ID its browser sent with the auth message (shared by the browser's tabs), or None.
    browser_id: str | None = None
    outbox: asyncio.Queue[Frame] = field(default_factory=asyncio.Queue)
    # Awareness client IDs this connection has announced and not yet removed.
    announced: set[int] = field(default_factory=set)


@dataclass(eq=False)
class LiveBoard:
    board_id: uuid.UUID
    doc: Doc[Any] = field(default_factory=Doc)
    participants: set[Participant] = field(default_factory=set)
    # Applied updates not yet appended to the update log, in apply order.
    pending: list[bytes] = field(default_factory=list)
    # Highest log seq written or loaded for this Board.
    last_seq: int = 0
    # Log entries written since the last snapshot.
    log_count: int = 0
    loaded: bool = False
    # The Board's locked flag. Changed under `lock` (see LiveBoards.set_locked).
    locked: bool = False
    # Set once the Board is deleted. A deleted copy is never written again.
    deleted: bool = False
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    retire_task: asyncio.Task[None] | None = None
    # Latest awareness entry per client ID: (clock, encoded entry). Presence only; never saved.
    presence: dict[int, tuple[int, bytes]] = field(default_factory=dict)
    # Estimate of size_bytes(). Exact at load and at each snapshot; grown by each applied update's
    # length in between, and replaced by the exact value whenever the exact size is measured.
    size_estimate: int = 0
    # True once the Board's size has reached the limit (it is then read-only for Editors).
    over_limit: bool = False

    def apply_update(self, update: bytes) -> None:
        """Apply one update to the live copy and queue it for the update log."""
        self.doc.apply_update(update)
        self.pending.append(update)

    def size_bytes(self) -> int:
        """Board size: the length of the encoded full state of the live copy."""
        return len(self.doc.get_update())

    def measure(self, limit: int) -> None:
        """Set the size from the exact encoded state, e.g. after loading."""
        self.size_estimate = self.size_bytes()
        self.over_limit = self.size_estimate >= limit

    def try_apply(self, update: bytes, limit: int) -> bool:
        """Apply `update` only if the Board stays within `limit` bytes; return whether it applied.

        While the estimate plus the update is well below the limit, the estimate decides. Near the
        limit the exact size is measured instead: the update is applied to a copy of the live state,
        so a refused update never touches this copy. Applied updates are queued as `apply_update`
        queues them.
        """
        if self.size_estimate + len(update) > limit * (1 - NEAR_LIMIT_FRACTION):
            exact = self._size_after(update)
            if exact > limit:
                return False
            self.size_estimate = exact
        else:
            self.size_estimate += len(update)
        self.apply_update(update)
        self.over_limit = self.size_estimate >= limit
        return True

    def _size_after(self, update: bytes) -> int:
        trial: Doc[Any] = Doc()
        trial.apply_update(self.doc.get_update())
        trial.apply_update(update)
        return len(trial.get_update())

    def broadcast(self, sender: Participant | None, frame: Frame) -> None:
        """Send `frame` to every connection except `sender`; `sender=None` sends to all."""
        for participant in self.participants:
            if participant is not sender:
                participant.outbox.put_nowait(frame)

    def broadcast_all(self, frame: Frame) -> None:
        for participant in self.participants:
            participant.outbox.put_nowait(frame)

    def disconnect(self, links: set[str] | None, reason: str, code: int) -> None:
        """Tell each connection on `links` (all when None) why, then close it with `code`."""
        notice = json.dumps({"type": "disconnect", "reason": reason})
        for participant in self.participants:
            if links is None or participant.link in links:
                participant.outbox.put_nowait(notice)
                participant.outbox.put_nowait(CloseFrame(code))

    def disconnect_participants(self, targets: set[Participant], reason: str, code: int) -> None:
        """Tell each of `targets` why, then close it with `code`."""
        notice = json.dumps({"type": "disconnect", "reason": reason})
        for participant in targets:
            participant.outbox.put_nowait(notice)
            participant.outbox.put_nowait(CloseFrame(code))

    def record_awareness(self, sender: Participant, update: bytes) -> None:
        """Keep the latest state per client ID so new connections can be told who is here."""
        for entry in awareness.decode_update(update):
            current = self.presence.get(entry.client_id)
            if current is not None and entry.clock < current[0]:
                continue
            if entry.state == awareness.NULL_STATE:
                self.presence.pop(entry.client_id, None)
                sender.announced.discard(entry.client_id)
            else:
                self.presence[entry.client_id] = (entry.clock, entry.raw)
                sender.announced.add(entry.client_id)

    def presence_frame(self) -> Frame | None:
        """One awareness frame with every stored state, or None when nobody is announced."""
        if not self.presence:
            return None
        entries = [raw for _, raw in self.presence.values()]
        return awareness.frame_from_update(awareness.encode_entries(entries))

    def remove_announced(self, sender: Participant) -> Frame | None:
        """Mark the clients a closing connection announced as removed; return the frame to relay."""
        removed: list[bytes] = []
        for client_id in sorted(sender.announced):
            current = self.presence.pop(client_id, None)
            if current is not None:
                removed.append(awareness.encode_removal(client_id, current[0] + 1))
        sender.announced.clear()
        if not removed:
            return None
        return awareness.frame_from_update(awareness.encode_entries(removed))


class LiveBoards:
    """The live registry for one server process, with its background flusher."""

    def __init__(
        self,
        pool: AsyncConnectionPool,
        *,
        flush_interval_seconds: float = 1.0,
        compaction_threshold: int = 500,
        max_board_bytes: int = DEFAULT_MAX_BOARD_BYTES,
        max_participants: int = DEFAULT_MAX_PARTICIPANTS,
        expiry_check_seconds: float = DEFAULT_EXPIRY_CHECK_SECONDS,
    ) -> None:
        self._pool = pool
        self._flush_interval = flush_interval_seconds
        self._compaction_threshold = compaction_threshold
        self._expiry_check_seconds = expiry_check_seconds
        self.max_board_bytes = max_board_bytes
        self.max_participants = max_participants
        self._boards: dict[uuid.UUID, LiveBoard] = {}
        self._flusher: asyncio.Task[None] | None = None
        self._expiry_checker: asyncio.Task[None] | None = None
        self._retiring: set[asyncio.Task[None]] = set()

    @property
    def pool(self) -> AsyncConnectionPool:
        return self._pool

    def get(self, board_id: uuid.UUID) -> LiveBoard | None:
        return self._boards.get(board_id)

    def start(self) -> None:
        """Start the background flusher and expiry check. Call from the app's lifespan startup."""
        self._flusher = asyncio.create_task(self._flush_loop())
        self._expiry_checker = asyncio.create_task(self._expiry_loop())

    async def stop(self) -> None:
        """Stop the background tasks, let final saves finish, and flush everything still pending."""
        for task in (self._flusher, self._expiry_checker):
            if task is not None:
                task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await task
        self._flusher = None
        self._expiry_checker = None
        if self._retiring:
            await asyncio.gather(*self._retiring, return_exceptions=True)
        for live in list(self._boards.values()):
            try:
                await self._checkpoint(live, snapshot=False)
            except Exception:
                logger.exception("final flush of a live Board failed")

    async def set_locked(self, board_id: uuid.UUID, locked: bool) -> None:
        """Store the Board's locked flag, then update the live copy and tell every open tab.

        The live copy is changed under its lock, after the database write. A load that is in
        progress finishes first, so the flag the copy ends with is always the stored one.
        """
        async with self._pool.connection() as conn:
            await boards_repo.set_locked(conn, board_id, locked)
        live = self._boards.get(board_id)
        if live is None:
            return
        async with live.lock:
            live.locked = locked
            live.broadcast_all(json.dumps({"type": "lock", "locked": locked}))

    async def replace_link(
        self, board_id: uuid.UUID, link: ReplaceableLink, secret_hash: str
    ) -> None:
        """Store the new hash of `link`, then disconnect every connection that used the old one.

        The database write comes first. A connection that joins after the write is refused by its
        own check after joining (see ws.py), so no connection can keep the old secret.
        """
        async with self._pool.connection() as conn:
            await boards_repo.set_link_hash(conn, board_id, link, secret_hash)
        live = self._boards.get(board_id)
        if live is not None:
            live.disconnect({link}, "link_replaced", CLOSE_LINK_REPLACED)

    async def remove_participant(
        self, board_id: uuid.UUID, client_id: int, requester_browser: str | None = None
    ) -> bool:
        """Disconnect the Participant that announced `client_id`, and its browser's other tabs.

        Returns whether its browser was remembered as removed, so it cannot rejoin (with any link)
        until the Owner lets removed people back in. A connection that sent no browser ID is only
        disconnected. The removal is written first, so a tab of that browser joining meanwhile is
        refused by its own check after joining (see ws.py).
        Raises ParticipantMissing when no connection announced `client_id`, and ParticipantIsOwner
        for the Owner's own connections: those on the Owner link, and those of `requester_browser`,
        the browser the Owner is removing from (so the Owner never keeps their own browser out).
        """
        live = self._boards.get(board_id)
        target = None
        if live is not None:
            target = next((p for p in live.participants if client_id in p.announced), None)
        if live is None or target is None:
            raise ParticipantMissing(str(client_id))
        if target.owner or (
            requester_browser is not None and target.browser_id == requester_browser
        ):
            raise ParticipantIsOwner(str(client_id))
        if target.browser_id is None:
            live.disconnect_participants({target}, "removed", CLOSE_REMOVED)
            return False
        async with self._pool.connection() as conn:
            await boards_repo.add_removal(conn, board_id, target.browser_id)
        same_browser = {
            p for p in live.participants if p.browser_id == target.browser_id and not p.owner
        }
        live.disconnect_participants(same_browser | {target}, "removed", CLOSE_REMOVED)
        return True

    async def clear_removals(self, board_id: uuid.UUID) -> int:
        """Let every removed browser back in. Returns how many there were."""
        async with self._pool.connection() as conn:
            return await boards_repo.clear_removals(conn, board_id)

    async def set_expiry(
        self, board_id: uuid.UUID, link: ReplaceableLink, days: int | None
    ) -> datetime | None:
        """Set `link`'s expiry: `days` from now, or never. The expiry task checks sessions."""
        async with self._pool.connection() as conn:
            return await boards_repo.set_link_expiry(conn, board_id, link, days)

    async def delete_board(self, board_id: uuid.UUID) -> None:
        """Delete the Board from Postgres and from the live registry, disconnecting everyone.

        No final save happens. The live copy is marked deleted under its lock before the rows go,
        so a flush that was running finishes first and no later write can recreate the Board.
        A join that starts meanwhile is either in the registry when it is popped (and disconnected
        here) or finds no Board when it loads (BoardMissing).
        """
        live = self._boards.get(board_id)
        if live is not None:
            async with live.lock:
                live.deleted = True
                live.pending.clear()
                async with self._pool.connection() as conn:
                    await boards_repo.delete_board(conn, board_id)
        else:
            async with self._pool.connection() as conn:
                await boards_repo.delete_board(conn, board_id)
        live = self._boards.pop(board_id, None)
        if live is None:
            return
        live.deleted = True
        live.pending.clear()
        live.disconnect(None, "deleted", CLOSE_BOARD_DELETED)

    async def join(self, board_id: uuid.UUID, participant: Participant) -> LiveBoard:
        """Add a connection to the Board, loading the live copy if needed.

        Raises BoardFull, adding nothing, when the Board already has `max_participants` connections,
        and BoardMissing when the Board does not exist.
        The check and the add happen before any await, so concurrent joins cannot overfill a Board.
        """
        live = self._boards.get(board_id)
        if live is not None and len(live.participants) >= self.max_participants:
            raise BoardFull(str(board_id))
        if live is None:
            live = LiveBoard(board_id=board_id)
            self._boards[board_id] = live
        live.participants.add(participant)
        try:
            await self._ensure_loaded(live)
        except BaseException:
            self.leave(board_id, participant)
            raise
        return live

    def leave(self, board_id: uuid.UUID, participant: Participant) -> None:
        live = self._boards.get(board_id)
        if live is None:
            return
        live.participants.discard(participant)
        if live.participants or live.retire_task is not None:
            return
        if not live.loaded:
            # The load failed, so there is nothing to save.
            del self._boards[board_id]
            return
        task = asyncio.create_task(self._retire(live))
        live.retire_task = task
        self._retiring.add(task)
        task.add_done_callback(self._retiring.discard)

    async def _retire(self, live: LiveBoard) -> None:
        """Final save after the last Participant leaves; then drop the live copy.

        A join that arrives meanwhile is still counted in `participants`, so the copy is kept
        and reused. The copy is only dropped once it has no participants and no pending
        updates, with no await between that check and the removal.
        """
        try:
            while True:
                if live.deleted:
                    return
                await self._checkpoint(live, snapshot=True)
                if live.participants:
                    return
                if live.pending:
                    continue
                if self._boards.get(live.board_id) is live:
                    del self._boards[live.board_id]
                return
        except Exception:
            # Keep the copy registered with its pending updates; the flusher retries them.
            logger.exception("final save of a live Board failed")
        finally:
            live.retire_task = None

    async def _ensure_loaded(self, live: LiveBoard) -> None:
        async with live.lock:
            if live.loaded:
                return
            async with self._pool.connection() as conn:
                settings = await boards_repo.load_settings(conn, live.board_id)
                if settings is None:
                    raise BoardMissing(str(live.board_id))
                state, updates = await boards_repo.load_document(conn, live.board_id)
                live.locked = settings.locked
            if state is not None:
                live.doc.apply_update(state)
            for _, update in updates:
                live.doc.apply_update(update)
            live.last_seq = updates[-1][0] if updates else 0
            live.log_count = len(updates)
            live.measure(self.max_board_bytes)
            live.loaded = True

    async def _checkpoint(self, live: LiveBoard, *, snapshot: bool) -> None:
        """Write pending updates; then write a snapshot if asked or if the log is too long."""
        async with live.lock:
            if not live.loaded or live.deleted:
                # Never snapshot a copy that was not loaded: it would overwrite the saved state.
                # A deleted Board is never written again.
                return
            await self._write_pending(live)
            if snapshot or live.log_count > self._compaction_threshold:
                state = live.doc.get_update()
                async with self._pool.connection() as conn:
                    await boards_repo.save_snapshot(conn, live.board_id, state, live.last_seq)
                live.log_count = 0
                # The snapshot has the exact size, so the estimate is reset to it.
                live.size_estimate = len(state)

    async def _write_pending(self, live: LiveBoard) -> None:
        if not live.pending:
            return
        batch = list(live.pending)
        async with self._pool.connection() as conn, conn.transaction():
            last_seq = await boards_repo.append_updates(conn, live.board_id, batch)
        live.last_seq = last_seq
        live.log_count += len(batch)
        # Only the batch is removed: updates applied during the write stay queued.
        del live.pending[: len(batch)]

    async def _expiry_loop(self) -> None:
        while True:
            await asyncio.sleep(self._expiry_check_seconds)
            try:
                await self._check_expiry()
            except Exception:
                logger.exception("expiry check failed")

    async def _check_expiry(self) -> None:
        """Disconnect every connection whose link has expired, on the Boards that are live."""
        live_ids = [board_id for board_id, live in self._boards.items() if live.participants]
        if not live_ids:
            return
        async with self._pool.connection() as conn:
            expired = await boards_repo.expired_boards(conn, live_ids)
        for board_id, links in expired.items():
            live = self._boards.get(board_id)
            if live is not None and links:
                live.disconnect(set(links), "link_expired", CLOSE_LINK_EXPIRED)

    async def _flush_loop(self) -> None:
        while True:
            await asyncio.sleep(self._flush_interval)
            for live in list(self._boards.values()):
                if not (live.pending or live.log_count > self._compaction_threshold):
                    continue
                try:
                    await self._checkpoint(live, snapshot=False)
                except Exception:
                    logger.exception("background flush of a live Board failed")
