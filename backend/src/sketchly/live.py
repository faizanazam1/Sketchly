"""Registry of live Boards: one pycrdt Doc per open Board, shared by its connections.

A live copy is loaded from Postgres (snapshot plus log) on the first join and dropped
when the last Participant leaves. Every applied update is appended to the update log
before it is broadcast.
"""

import asyncio
import uuid
from dataclasses import dataclass, field
from typing import Any

from psycopg_pool import AsyncConnectionPool
from pycrdt import Doc

from sketchly import boards_repo

# Outgoing frames: bytes are binary y-protocols messages, str is a JSON control message.
Frame = bytes | str


@dataclass(eq=False)
class Participant:
    """One WebSocket connection on one Board, with its outgoing queue."""

    role: str
    owner: bool
    outbox: asyncio.Queue[Frame] = field(default_factory=asyncio.Queue)


@dataclass(eq=False)
class LiveBoard:
    board_id: uuid.UUID
    doc: Doc[Any] = field(default_factory=Doc)
    participants: set[Participant] = field(default_factory=set)
    _loaded: bool = False
    _lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    async def ensure_loaded(self, pool: AsyncConnectionPool) -> None:
        async with self._lock:
            if self._loaded:
                return
            async with pool.connection() as conn:
                state, updates = await boards_repo.load_document(conn, self.board_id)
            if state is not None:
                self.doc.apply_update(state)
            for update in updates:
                self.doc.apply_update(update)
            self._loaded = True

    async def apply_update(self, pool: AsyncConnectionPool, update: bytes) -> None:
        """Apply one update to the live copy and append it to the update log."""
        async with self._lock:
            self.doc.apply_update(update)
            async with pool.connection() as conn:
                await boards_repo.append_update(conn, self.board_id, update)

    def broadcast(self, sender: Participant, frame: Frame) -> None:
        for participant in self.participants:
            if participant is not sender:
                participant.outbox.put_nowait(frame)


class LiveBoards:
    """The live registry for one server process."""

    def __init__(self, pool: AsyncConnectionPool) -> None:
        self._pool = pool
        self._boards: dict[uuid.UUID, LiveBoard] = {}

    @property
    def pool(self) -> AsyncConnectionPool:
        return self._pool

    async def join(self, board_id: uuid.UUID, participant: Participant) -> LiveBoard:
        live = self._boards.get(board_id)
        if live is None:
            live = LiveBoard(board_id=board_id)
            self._boards[board_id] = live
        live.participants.add(participant)
        try:
            await live.ensure_loaded(self._pool)
        except BaseException:
            self.leave(board_id, participant)
            raise
        return live

    def leave(self, board_id: uuid.UUID, participant: Participant) -> None:
        live = self._boards.get(board_id)
        if live is None:
            return
        live.participants.discard(participant)
        if not live.participants:
            del self._boards[board_id]
