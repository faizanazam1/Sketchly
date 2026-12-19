"""WebSocket endpoint `/api/ws`: auth-first, then y-protocols sync and awareness.

Protocol (see docs/implementation.md):
1. First message must be text `{"type":"auth","secret":...}`; otherwise close 4400.
2. Unknown secret: close 4404. Known: reply with a text `session` message.
3. Binary frames are y-protocols messages; text frames may be `ping` (answered with `pong`).
4. A connection beyond the Board's participant limit is closed with 4409 before any session message.
5. An expired link is closed with 4411 before any session message. Disconnects the server makes
   later (replaced link, expiry, deleted Board) are sent as a `disconnect` message, then the close.
6. The auth message may carry `browser`, a random ID shared by the browser's tabs. A browser the
   Owner removed is closed with 4413 before any session message; the Owner's own link always joins.
Secrets are never logged.
"""

import asyncio
import contextlib
import json
from typing import Any

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from psycopg_pool import AsyncConnectionPool
from pycrdt import (
    YMessageType,
    YSyncMessageType,
    create_sync_message,
    create_update_message,
    handle_sync_message,
    read_message,
)

from sketchly import awareness, boards_repo
from sketchly.live import (
    BoardFull,
    BoardMissing,
    CloseFrame,
    Frame,
    LiveBoard,
    LiveBoards,
    Participant,
)
from sketchly.secrets_util import hash_secret

router = APIRouter()

CLOSE_BAD_AUTH = 4400
CLOSE_NOT_FOUND = 4404
CLOSE_BOARD_FULL = 4409
CLOSE_LINK_EXPIRED = 4411
CLOSE_REMOVED = 4413
EMPTY_UPDATE = b"\x00\x00"


@router.websocket("/api/ws")
async def board_socket(websocket: WebSocket) -> None:
    await websocket.accept()
    auth = await _read_auth(websocket)
    if auth is None:
        await _close(websocket, CLOSE_BAD_AUTH)
        return
    secret, browser_id = auth

    pool: AsyncConnectionPool = websocket.app.state.pool
    registry: LiveBoards = websocket.app.state.live_boards
    secret_hash = hash_secret(secret)
    access = await _lookup(pool, secret_hash)
    if access is None:
        await _close(websocket, CLOSE_NOT_FOUND)
        return
    if access.expired:
        await _close(websocket, CLOSE_LINK_EXPIRED)
        return

    role = "viewer" if access.link == "view" else "editor"
    owner = access.link == "owner"
    if not owner and await _removed(pool, access.board_id, browser_id):
        await _close(websocket, CLOSE_REMOVED)
        return
    participant = Participant(role=role, owner=owner, link=access.link, browser_id=browser_id)
    try:
        live = await registry.join(access.board_id, participant)
    except BoardFull:
        await _close(websocket, CLOSE_BOARD_FULL)
        return
    except BoardMissing:
        await _close(websocket, CLOSE_NOT_FOUND)
        return
    except Exception:
        await _close(websocket, 1011)
        return

    # A replace, expiry or delete may have landed between the lookup and the join. Each of those
    # writes to the database before it looks for connections, so checking again now, after the join,
    # catches every case: either the change was already visible (refused here) or this connection
    # was in the Board's list when the change looked for it (disconnected there).
    # A removal of this browser may have landed meanwhile too, and is written before it disconnects.
    current = await _lookup(pool, secret_hash)
    if current is None or current.expired:
        registry.leave(access.board_id, participant)
        await _close(websocket, CLOSE_NOT_FOUND if current is None else CLOSE_LINK_EXPIRED)
        return
    if not owner and await _removed(pool, access.board_id, browser_id):
        registry.leave(access.board_id, participant)
        await _close(websocket, CLOSE_REMOVED)
        return

    # The live copy's flag is the current one: an Owner lock may have changed it since the lookup.
    await websocket.send_text(
        json.dumps(
            {
                "type": "session",
                "boardId": str(access.board_id),
                "role": role,
                "owner": owner,
                "locked": live.locked,
                "overLimit": live.over_limit,
            }
        )
    )

    sender = asyncio.create_task(_pump(websocket, participant.outbox))
    receiver = asyncio.create_task(_receive_loop(websocket, registry, live, participant))
    try:
        participant.outbox.put_nowait(create_sync_message(live.doc))
        presence = live.presence_frame()
        if presence is not None:
            participant.outbox.put_nowait(presence)
        # The connection ends when the client goes away or the server closes it (a disconnect).
        done, _ = await asyncio.wait({sender, receiver}, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            _raise_unless_socket_gone(task)
    finally:
        removal = live.remove_announced(participant)
        if removal is not None:
            live.broadcast(participant, removal)
        registry.leave(access.board_id, participant)
        sender.cancel()
        receiver.cancel()


async def _lookup(pool: AsyncConnectionPool, secret_hash: str) -> boards_repo.BoardAccess | None:
    async with pool.connection() as conn:
        return await boards_repo.find_access(conn, secret_hash)


async def _removed(pool: AsyncConnectionPool, board_id: Any, browser_id: str | None) -> bool:
    if browser_id is None:
        return False
    async with pool.connection() as conn:
        return await boards_repo.is_removed(conn, board_id, browser_id)


def _raise_unless_socket_gone(task: asyncio.Task[None]) -> None:
    """A finished connection task ends normally, or because its socket went away."""
    if task.cancelled():
        return
    error = task.exception()
    if error is None or isinstance(error, WebSocketDisconnect):
        return
    raise error


async def _receive_loop(
    websocket: WebSocket,
    registry: LiveBoards,
    live: LiveBoard,
    participant: Participant,
) -> None:
    while True:
        message = await websocket.receive()
        if message["type"] == "websocket.disconnect":
            return
        data = message.get("bytes")
        text = message.get("text")
        if data is not None:
            await _handle_binary(registry, live, participant, data)
        elif text is not None:
            _handle_text(participant, text)


async def _handle_binary(
    registry: LiveBoards, live: LiveBoard, participant: Participant, data: bytes
) -> None:
    if not data or live.deleted:
        return
    if data[0] == YMessageType.AWARENESS:
        try:
            update = awareness.update_from_frame(data)
            awareness.decode_update(update)
        except ValueError:
            return
        live.record_awareness(participant, update)
        live.broadcast(participant, data)
        return
    if data[0] != YMessageType.SYNC or len(data) < 2:
        return

    payload = data[1:]
    if payload[0] == YSyncMessageType.SYNC_STEP1:
        reply = handle_sync_message(payload, live.doc)
        if reply is not None:
            participant.outbox.put_nowait(reply)
        return

    update = read_message(payload[1:])
    if update == EMPTY_UPDATE:
        return
    if live.locked:
        participant.outbox.put_nowait(json.dumps({"type": "refused", "reason": "locked"}))
        return
    if participant.role != "editor":
        participant.outbox.put_nowait(json.dumps({"type": "refused", "reason": "viewer"}))
        return
    _apply_editor_update(registry, live, participant, update)


def _apply_editor_update(
    registry: LiveBoards, live: LiveBoard, participant: Participant, update: bytes
) -> None:
    """Apply an Editor's update unless it would take the Board past its size limit.

    A refused update is reported to its sender only. When the Board's over-limit state changes,
    every connection is told, the sender included.
    """
    was_over_limit = live.over_limit
    if not live.try_apply(update, registry.max_board_bytes):
        participant.outbox.put_nowait(json.dumps({"type": "refused", "reason": "too_large"}))
        return
    live.broadcast(participant, create_update_message(update))
    if live.over_limit != was_over_limit:
        live.broadcast(None, json.dumps({"type": "overLimit", "overLimit": live.over_limit}))


def _handle_text(participant: Participant, text: str) -> None:
    try:
        message: Any = json.loads(text)
    except ValueError:
        return
    if isinstance(message, dict) and message.get("type") == "ping":
        participant.outbox.put_nowait(json.dumps({"type": "pong"}))


# A browser ID is a random UUID; anything else is ignored rather than refused.
_BROWSER_ID_MAX = 64


async def _read_auth(websocket: WebSocket) -> tuple[str, str | None] | None:
    """The secret and browser ID of the auth message, or None if the first message is not one."""
    message = await websocket.receive()
    if message["type"] != "websocket.receive":
        return None
    text = message.get("text")
    if text is None:
        return None
    try:
        parsed: Any = json.loads(text)
    except ValueError:
        return None
    if not isinstance(parsed, dict) or parsed.get("type") != "auth":
        return None
    secret = parsed.get("secret")
    if not isinstance(secret, str) or not secret:
        return None
    browser = parsed.get("browser")
    valid = (
        isinstance(browser, str) and 0 < len(browser) <= _BROWSER_ID_MAX and browser.isprintable()
    )
    return secret, browser if valid else None


async def _pump(websocket: WebSocket, outbox: asyncio.Queue[Frame]) -> None:
    """Drain one connection's outbox onto its socket until the socket goes away or is closed."""
    try:
        while True:
            frame: Frame = await outbox.get()
            if isinstance(frame, CloseFrame):
                await websocket.close(code=frame.code)
                return
            if isinstance(frame, bytes):
                await websocket.send_bytes(frame)
            else:
                await websocket.send_text(frame)
    except RuntimeError, OSError, WebSocketDisconnect:
        return


async def _close(websocket: WebSocket, code: int) -> None:
    # The client may already be gone; closing a dead socket is not an error here.
    with contextlib.suppress(RuntimeError, OSError, WebSocketDisconnect):
        await websocket.close(code=code)
