"""Database size gate: pauses Board creation once the database passes its size limit.

The size reading comes from `pg_database_size` and is reused for `cache_seconds`, so a
burst of creations costs one query.
"""

import time
from collections.abc import Callable

from psycopg_pool import AsyncConnectionPool

from sketchly import boards_repo


class StorageGate:
    def __init__(
        self,
        pool: AsyncConnectionPool,
        *,
        limit_bytes: int,
        cache_seconds: float,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._pool = pool
        self._limit = limit_bytes
        self._cache_seconds = cache_seconds
        self._clock = clock
        self._checked_at: float | None = None
        self._size = 0

    async def creation_paused(self) -> bool:
        """True when the database is over the limit, on a reading at most `cache_seconds` old."""
        now = self._clock()
        if self._checked_at is None or now - self._checked_at >= self._cache_seconds:
            async with self._pool.connection() as conn:
                self._size = await boards_repo.database_size_bytes(conn)
            self._checked_at = now
        return self._size > self._limit
