"""SQL for Boards, snapshots and the update log. No ORM."""

import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from psycopg import AsyncConnection

Link = Literal["edit", "view", "owner"]
# The two links the Owner can replace and give an expiry. The Owner link never expires.
ReplaceableLink = Literal["edit", "view"]

# Column names are fixed here, never built from request input.
_HASH_COLUMN: dict[ReplaceableLink, str] = {"edit": "edit_hash", "view": "view_hash"}
_EXPIRY_COLUMN: dict[ReplaceableLink, str] = {"edit": "edit_expires_at", "view": "view_expires_at"}


@dataclass(frozen=True)
class BoardAccess:
    """A Board and which of its links a secret hash matched."""

    board_id: uuid.UUID
    link: Link
    locked: bool
    # True when the matched link has an expiry that has passed (never for the Owner link).
    expired: bool


@dataclass(frozen=True)
class BoardSettings:
    """What the Owner sees about a Board: its lock state and the expiry of each replaceable link."""

    locked: bool
    edit_expires_at: datetime | None
    view_expires_at: datetime | None
    # How many browsers the Owner has removed and not let back in.
    removed_count: int = 0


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
        SELECT id, locked, link,
               COALESCE(CASE link WHEN 'edit' THEN edit_expires_at
                                  WHEN 'view' THEN view_expires_at END <= now(), false)
        FROM (
            SELECT id, locked, edit_expires_at, view_expires_at,
                   CASE WHEN edit_hash = %(h)s THEN 'edit'
                        WHEN view_hash = %(h)s THEN 'view'
                        ELSE 'owner' END AS link
            FROM boards
            WHERE %(h)s IN (edit_hash, view_hash, owner_hash)
        ) AS matched
        """,
        {"h": secret_hash},
    )
    row = await cursor.fetchone()
    if row is None:
        return None
    board_id, locked, link, expired = row
    return BoardAccess(board_id=board_id, link=link, locked=bool(locked), expired=bool(expired))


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


async def load_settings(conn: AsyncConnection, board_id: uuid.UUID) -> BoardSettings | None:
    """The Board's lock flag and link expiries, or None when the Board does not exist."""
    cursor = await conn.execute(
        """
        SELECT locked, edit_expires_at, view_expires_at,
               (SELECT count(*) FROM board_removals WHERE board_id = boards.id)
        FROM boards WHERE id = %s
        """,
        (board_id,),
    )
    row = await cursor.fetchone()
    if row is None:
        return None
    return BoardSettings(
        locked=bool(row[0]),
        edit_expires_at=row[1],
        view_expires_at=row[2],
        removed_count=int(row[3]),
    )


async def is_removed(conn: AsyncConnection, board_id: uuid.UUID, browser_id: str) -> bool:
    """Whether the Owner removed this browser from the Board."""
    cursor = await conn.execute(
        "SELECT 1 FROM board_removals WHERE board_id = %s AND browser_id = %s",
        (board_id, browser_id),
    )
    return await cursor.fetchone() is not None


async def add_removal(conn: AsyncConnection, board_id: uuid.UUID, browser_id: str) -> None:
    """Remember that the Owner removed this browser. Removing it again changes nothing."""
    await conn.execute(
        "INSERT INTO board_removals (board_id, browser_id) VALUES (%s, %s) ON CONFLICT DO NOTHING",
        (board_id, browser_id),
    )


async def clear_removals(conn: AsyncConnection, board_id: uuid.UUID) -> int:
    """Let every removed browser back in; return how many there were."""
    cursor = await conn.execute("DELETE FROM board_removals WHERE board_id = %s", (board_id,))
    return cursor.rowcount


async def set_link_hash(
    conn: AsyncConnection, board_id: uuid.UUID, link: ReplaceableLink, secret_hash: str
) -> None:
    """Replace the stored hash of one link; the old hash stops matching at once."""
    await conn.execute(
        f"UPDATE boards SET {_HASH_COLUMN[link]} = %s, updated_at = now() WHERE id = %s",
        (secret_hash, board_id),
    )


async def set_link_expiry(
    conn: AsyncConnection, board_id: uuid.UUID, link: ReplaceableLink, days: int | None
) -> datetime | None:
    """Set one link's expiry to `days` from now, or never (None). Returns the new expiry."""
    column = _EXPIRY_COLUMN[link]
    cursor = await conn.execute(
        f"""
        UPDATE boards
        SET {column} = CASE WHEN %(days)s::int IS NULL THEN NULL
                            ELSE now() + make_interval(days => %(days)s::int) END,
            updated_at = now()
        WHERE id = %(id)s
        RETURNING {column}
        """,
        {"days": days, "id": board_id},
    )
    row = await cursor.fetchone()
    if row is None:
        raise LookupError(str(board_id))
    expires_at: datetime | None = row[0]
    return expires_at


async def expired_boards(
    conn: AsyncConnection, board_ids: list[uuid.UUID]
) -> dict[uuid.UUID, set[ReplaceableLink]]:
    """For the given Boards, the links whose expiry has passed."""
    cursor = await conn.execute(
        """
        SELECT id, edit_expires_at <= now(), view_expires_at <= now()
        FROM boards
        WHERE id = ANY(%s)
          AND (edit_expires_at <= now() OR view_expires_at <= now())
        """,
        (board_ids,),
    )
    expired: dict[uuid.UUID, set[ReplaceableLink]] = {}
    for board_id, edit_expired, view_expired in await cursor.fetchall():
        links: set[ReplaceableLink] = set()
        if edit_expired:
            links.add("edit")
        if view_expired:
            links.add("view")
        expired[board_id] = links
    return expired


async def delete_board(conn: AsyncConnection, board_id: uuid.UUID) -> None:
    """Delete the Board; its snapshot and update log go with it (ON DELETE CASCADE)."""
    await conn.execute("DELETE FROM boards WHERE id = %s", (board_id,))


async def set_locked(conn: AsyncConnection, board_id: uuid.UUID, locked: bool) -> None:
    await conn.execute(
        "UPDATE boards SET locked = %s, updated_at = now() WHERE id = %s",
        (locked, board_id),
    )
