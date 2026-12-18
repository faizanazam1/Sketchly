"""WebSocket endpoint `/api/ws`: auth-first, then y-protocols sync and awareness.

Protocol (see docs/implementation.md):
1. First message must be text `{"type":"auth","secret":...}`; otherwise close 4400.
2. Unknown secret: close 4404. Known: reply with a text `session` message.
3. Binary frames are y-protocols messages; text frames may be `ping` (answered with `pong`).
4. A connection beyond the Board's participant limit is closed with 4409 before any session message.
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
from sketchly.live import BoardFull, Frame, LiveBoard, LiveBoards, Participant
from sketchly.secrets_util import hash_secret

router = APIRouter()

CLOSE_BAD_AUTH = 4400
CLOSE_NOT_FOUND = 4404
CLOSE_BOARD_FULL = 4409
EMPTY_UPDATE = b"\x00\x00"


@router.websocket("/api/ws")
async def board_socket(websocket: WebSocket) -> None:
    await websocket.accept()
    secret = await _read_auth(websocket)
    if secret is None:
        await _close(websocket, CLOSE_BAD_AUTH)
        return

    pool: AsyncConnectionPool = websocket.app.state.pool
    registry: LiveBoards = websocket.app.state.live_boards
    async with pool.connection() as conn:
        access = await boards_repo.find_access(conn, hash_secret(secret))
    if access is None:
        await _close(websocket, CLOSE_NOT_FOUND)
        return

    role = "viewer" if access.link == "view" else "editor"
    owner = access.link == "owner"
    participant = Participant(role=role, owner=owner)
    try:
        live = await registry.join(access.board_id, participant)
    except BoardFull:
        await _close(websocket, CLOSE_BOARD_FULL)
        return
    except Exception:
        await _close(websocket, 1011)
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
    try:
        participant.outbox.put_nowait(create_sync_message(live.doc))
        presence = live.presence_frame()
        if presence is not None:
            participant.outbox.put_nowait(presence)
        await _receive_loop(websocket, registry, live, participant)
    except WebSocketDisconnect:
        pass
    finally:
        removal = live.remove_announced(participant)
        if removal is not None:
            live.broadcast(participant, removal)
        registry.leave(access.board_id, participant)
        sender.cancel()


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
    if not data:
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


async def _read_auth(websocket: WebSocket) -> str | None:
    """Return the secret from the auth message, or None if the first message is not one."""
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
    return secret if isinstance(secret, str) and secret else None


async def _pump(websocket: WebSocket, outbox: asyncio.Queue[Frame]) -> None:
    """Drain one connection's outbox onto its socket until the socket goes away."""
    try:
        while True:
            frame: Frame = await outbox.get()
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
