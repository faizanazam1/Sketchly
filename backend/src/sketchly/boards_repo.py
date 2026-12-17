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
) -> tuple[bytes | None, list[bytes]]:
    """Return the Board's snapshot state (if any) and every logged update, in order."""
    cursor = await conn.execute(
        "SELECT state FROM snapshots WHERE board_id = %s",
        (board_id,),
    )
    row = await cursor.fetchone()
    state = bytes(row[0]) if row is not None else None
    cursor = await conn.execute(
        'SELECT "update" FROM update_log WHERE board_id = %s ORDER BY seq',
        (board_id,),
    )
    updates = [bytes(r[0]) for r in await cursor.fetchall()]
    return state, updates


async def append_update(conn: AsyncConnection, board_id: uuid.UUID, update: bytes) -> None:
    await conn.execute(
        'INSERT INTO update_log (board_id, "update") VALUES (%s, %s)',
        (board_id, update),
    )
