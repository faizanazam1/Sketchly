"""Batched update-log writes, compaction and reloading, through the live registry."""

import asyncio
import uuid
from collections.abc import AsyncIterator, Iterator
from typing import Any

import psycopg
import pytest
from psycopg_pool import AsyncConnectionPool
from pycrdt import Doc, Map

from sketchly.db import create_pool
from sketchly.live import LiveBoards, Participant


class Author:
    """Stands in for a browser: makes edits and returns each one as a Yjs update."""

    def __init__(self) -> None:
        self.doc: Doc[Any] = Doc()
        self.shapes: Any = self.doc.get("shapes", type=Map)

    def edit(self, key: str, value: int) -> bytes:
        before = self.doc.get_state()
        self.shapes[key] = value
        return self.doc.get_update(before)


@pytest.fixture
async def pool(migrated_database: str) -> AsyncIterator[AsyncConnectionPool]:
    pool = create_pool(migrated_database)
    await pool.open()
    yield pool
    await pool.close()


@pytest.fixture
def board_id(migrated_database: str) -> Iterator[uuid.UUID]:
    new_id = uuid.uuid4()
    with psycopg.connect(migrated_database, autocommit=True) as conn:
        conn.execute(
            "INSERT INTO boards (id, edit_hash, view_hash, owner_hash) VALUES (%s, %s, %s, %s)",
            (new_id, f"e{new_id}", f"v{new_id}", f"o{new_id}"),
        )
    yield new_id


def _counts(database_url: str, board_id: uuid.UUID) -> tuple[int, int, int | None]:
    """(log rows, snapshot size or -1 if none, boards.size_bytes) for a Board."""
    with psycopg.connect(database_url) as conn:
        log_rows = conn.execute(
            "SELECT count(*) FROM update_log WHERE board_id = %s", (board_id,)
        ).fetchone()
        snap = conn.execute(
            "SELECT state, size_bytes FROM snapshots WHERE board_id = %s", (board_id,)
        ).fetchone()
        board = conn.execute("SELECT size_bytes FROM boards WHERE id = %s", (board_id,)).fetchone()
    assert log_rows is not None and board is not None
    snap_size = -1 if snap is None else int(snap[1])
    return int(log_rows[0]), snap_size, int(board[0])


async def _settle(seconds: float = 0.15) -> None:
    await asyncio.sleep(seconds)


async def test_updates_are_flushed_to_the_log_in_the_background(
    pool: AsyncConnectionPool, board_id: uuid.UUID, migrated_database: str
) -> None:
    registry = LiveBoards(pool, flush_interval_seconds=0.02, compaction_threshold=500)
    registry.start()
    try:
        alice = Participant(role="editor", owner=False, link="edit")
        live = await registry.join(board_id, alice)
        author = Author()
        live.apply_update(author.edit("a", 1))
        live.apply_update(author.edit("b", 2))
        assert len(live.pending) == 2
        await _settle()
        assert live.pending == []
        assert _counts(migrated_database, board_id)[0] == 2
        registry.leave(board_id, alice)
    finally:
        await registry.stop()


async def test_last_leave_snapshots_and_drops_the_log(
    pool: AsyncConnectionPool, board_id: uuid.UUID, migrated_database: str
) -> None:
    registry = LiveBoards(pool, flush_interval_seconds=60, compaction_threshold=500)
    alice = Participant(role="editor", owner=False, link="edit")
    live = await registry.join(board_id, alice)
    author = Author()
    for i in range(5):
        live.apply_update(author.edit(f"k{i}", i))
    expected_size = live.size_bytes()

    registry.leave(board_id, alice)
    await _settle()
    assert registry.get(board_id) is None

    log_rows, snap_size, board_size = _counts(migrated_database, board_id)
    assert log_rows == 0
    assert snap_size == expected_size
    assert board_size == expected_size

    # A fresh registry reloads the same state from the snapshot alone.
    reloaded = LiveBoards(pool)
    bob = Participant(role="editor", owner=False, link="edit")
    copy = await reloaded.join(board_id, bob)
    assert copy.doc.get_update() == author.doc.get_update()
    reloaded.leave(board_id, bob)
    await _settle()
    await registry.stop()
    await reloaded.stop()


async def test_log_past_the_threshold_is_compacted_into_a_snapshot(
    pool: AsyncConnectionPool, board_id: uuid.UUID, migrated_database: str
) -> None:
    registry = LiveBoards(pool, flush_interval_seconds=0.02, compaction_threshold=5)
    registry.start()
    try:
        alice = Participant(role="editor", owner=False, link="edit")
        live = await registry.join(board_id, alice)
        author = Author()
        for i in range(5):
            live.apply_update(author.edit(f"k{i}", i))
        await _settle()
        # Five entries is not over the threshold of five: still in the log.
        assert _counts(migrated_database, board_id)[:2] == (5, -1)

        live.apply_update(author.edit("k5", 5))
        await _settle()
        log_rows, snap_size, _ = _counts(migrated_database, board_id)
        assert log_rows == 0
        assert snap_size == len(author.doc.get_update())

        live.apply_update(author.edit("after", 6))
        await _settle()
        assert _counts(migrated_database, board_id)[0] == 1
        registry.leave(board_id, alice)
    finally:
        await registry.stop()


async def test_join_during_the_final_save_sees_every_update(
    pool: AsyncConnectionPool, board_id: uuid.UUID
) -> None:
    registry = LiveBoards(pool, flush_interval_seconds=60, compaction_threshold=500)
    alice = Participant(role="editor", owner=False, link="edit")
    live = await registry.join(board_id, alice)
    author = Author()
    live.apply_update(author.edit("first", 1))
    # Leave starts the final save; a new Participant joins before it finishes.
    registry.leave(board_id, alice)
    bob = Participant(role="editor", owner=False, link="edit")
    copy = await registry.join(board_id, bob)
    assert copy.doc.get_update() == author.doc.get_update()

    live.apply_update(author.edit("second", 2))
    assert copy.doc.get_update() == author.doc.get_update()
    registry.leave(board_id, bob)
    await registry.stop()

    # After the save, a join that reloads from Postgres sees both edits.
    fresh = LiveBoards(pool)
    carol = Participant(role="editor", owner=False, link="edit")
    reloaded = await fresh.join(board_id, carol)
    assert reloaded.doc.get_update() == author.doc.get_update()
    fresh.leave(board_id, carol)
    await fresh.stop()


async def test_stop_flushes_pending_updates(
    pool: AsyncConnectionPool, board_id: uuid.UUID, migrated_database: str
) -> None:
    registry = LiveBoards(pool, flush_interval_seconds=60, compaction_threshold=500)
    alice = Participant(role="editor", owner=False, link="edit")
    live = await registry.join(board_id, alice)
    live.apply_update(Author().edit("x", 1))
    await registry.stop()
    assert _counts(migrated_database, board_id)[0] == 1
