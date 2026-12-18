"""SQL for Boards, snapshots and the update log. No ORM."""

import uuid
from dataclasses import dataclass
from typing import Literal

from psycopg import AsyncConnection

Link = Literal["edit", "view", "owner"]


@dataclass(frozen=True)
class BoardAccess:
    """A Board and which of its links a secret hash matched."""

    board_id: uuid.UUID
    link: Link
    locked: bool


async def insert_board(
    conn: AsyncConnection,
    board_id: uuid.UUID,
    edit_hash: str,
    view_hash: str,
    owner_hash: str,
) -> None:
    await conn.execute(
        "INSERT INTO boards (id, edit_hash, view_hash, owner_hash) VALUES (%s, %s, %s, %s)",
        (board_id, edit_hash, view_hash, owner_hash),
    )


async def database_size_bytes(conn: AsyncConnection) -> int:
    """Size of the whole database, as Postgres reports it."""
    cursor = await conn.execute("SELECT pg_database_size(current_database())")
    row = await cursor.fetchone()
    if row is None:
        raise RuntimeError("pg_database_size returned no row")
    return int(row[0])


async def find_access(conn: AsyncConnection, secret_hash: str) -> BoardAccess | None:
    """Resolve a secret hash to the Board and the link it belongs to, or None."""
    cursor = await conn.execute(
        """
        SELECT id, locked,
               CASE WHEN edit_hash = %(h)s THEN 'edit'
                    WHEN view_hash = %(h)s THEN 'view'
                    ELSE 'owner' END
        FROM boards
        WHERE %(h)s IN (edit_hash, view_hash, owner_hash)
        """,
        {"h": secret_hash},
    )
    row = await cursor.fetchone()
    if row is None:
        return None
    board_id, locked, link = row
    return BoardAccess(board_id=board_id, link=link, locked=bool(locked))


async def load_document(
    conn: AsyncConnection, board_id: uuid.UUID
) -> tuple[bytes | None, list[tuple[int, bytes]]]:
    """Return the Board's snapshot state (if any) and every logged update as (seq, update)."""
    cursor = await conn.execute(
        "SELECT state FROM snapshots WHERE board_id = %s",
        (board_id,),
    )
    row = await cursor.fetchone()
    state = bytes(row[0]) if row is not None else None
    cursor = await conn.execute(
        'SELECT seq, "update" FROM update_log WHERE board_id = %s ORDER BY seq',
        (board_id,),
    )
    updates = [(int(r[0]), bytes(r[1])) for r in await cursor.fetchall()]
    return state, updates


async def append_updates(conn: AsyncConnection, board_id: uuid.UUID, updates: list[bytes]) -> int:
    """Append updates to the log in order (inside the caller's transaction); return the last seq."""
    last_seq = 0
    for update in updates:
        cursor = await conn.execute(
            'INSERT INTO update_log (board_id, "update") VALUES (%s, %s) RETURNING seq',
            (board_id, update),
        )
        row = await cursor.fetchone()
        if row is None:
            raise RuntimeError("INSERT ... RETURNING returned no row")
        last_seq = int(row[0])
    return last_seq


async def save_snapshot(
    conn: AsyncConnection,
    board_id: uuid.UUID,
    state: bytes,
    covers_seq: int,
) -> None:
    """Replace the Board's snapshot and drop the log entries it covers, in one transaction.

    `state` must include every update with seq <= `covers_seq` and nothing that is not
    yet in the log beyond that (the caller holds the Board's lock and flushes first).
    """
    size = len(state)
    async with conn.transaction():
        await conn.execute(
            """
            INSERT INTO snapshots (board_id, state, size_bytes)
            VALUES (%s, %s, %s)
            ON CONFLICT (board_id) DO UPDATE
                SET state = EXCLUDED.state,
                    size_bytes = EXCLUDED.size_bytes,
                    created_at = now()
            """,
            (board_id, state, size),
        )
        await conn.execute(
            "UPDATE boards SET size_bytes = %s, updated_at = now() WHERE id = %s",
            (size, board_id),
        )
        await conn.execute(
            "DELETE FROM update_log WHERE board_id = %s AND seq <= %s",
            (board_id, covers_seq),
        )


async def load_locked(conn: AsyncConnection, board_id: uuid.UUID) -> bool:
    """The Board's stored locked flag (False when the Board does not exist)."""
    cursor = await conn.execute("SELECT locked FROM boards WHERE id = %s", (board_id,))
    row = await cursor.fetchone()
    return bool(row[0]) if row is not None else False


async def set_locked(conn: AsyncConnection, board_id: uuid.UUID, locked: bool) -> None:
    await conn.execute(
        "UPDATE boards SET locked = %s, updated_at = now() WHERE id = %s",
        (locked, board_id),
    )
