"""Owner actions: HTTP endpoints authorised by the Owner secret.

The Owner secret is sent in the header `Authorization: Bearer <ownerSecret>`, never in the URL.
A request without that header gets 401. Any other secret, unknown or an Edit or View secret, gets
the same 404, so the response never says whether a Board exists. Secrets are never logged.

Owner actions: lock and unlock, get the Board's settings (lock, link expiries and how many browsers
are removed), replace the Edit or View link, set a link's expiry (never, 1, 7 or 30 days), remove a
Participant, let removed browsers back in, and delete the Board. All of them go on
`router` and use the `owner_board` dependency.
"""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel

from sketchly import boards_repo
from sketchly.live import ParticipantIsOwner, ParticipantMissing
from sketchly.secrets_util import hash_secret, new_secret

router = APIRouter(prefix="/api/owner")

_NOT_FOUND = "Not Found"


def _bearer_secret(authorization: str | None) -> str:
    if authorization is None:
        raise HTTPException(
            status_code=401, detail="Owner secret required", headers={"WWW-Authenticate": "Bearer"}
        )
    scheme, _, secret = authorization.partition(" ")
    if scheme != "Bearer" or not secret.strip():
        raise HTTPException(
            status_code=401, detail="Owner secret required", headers={"WWW-Authenticate": "Bearer"}
        )
    return secret.strip()


async def owner_board(
    request: Request,
    authorization: Annotated[str | None, Header()] = None,
) -> uuid.UUID:
    """Resolve the Owner secret to its Board ID. Any other secret, or none that matches, is 404."""
    secret = _bearer_secret(authorization)
    async with request.app.state.pool.connection() as conn:
        access = await boards_repo.find_access(conn, hash_secret(secret))
    if access is None or access.link != "owner":
        raise HTTPException(status_code=404, detail=_NOT_FOUND)
    return access.board_id


@router.post("/lock")
async def lock_board(
    request: Request,
    board_id: Annotated[uuid.UUID, Depends(owner_board)],
) -> dict[str, bool]:
    await request.app.state.live_boards.set_locked(board_id, True)
    return {"locked": True}


@router.post("/unlock")
async def unlock_board(
    request: Request,
    board_id: Annotated[uuid.UUID, Depends(owner_board)],
) -> dict[str, bool]:
    await request.app.state.live_boards.set_locked(board_id, False)
    return {"locked": False}


class ExpiryRequest(BaseModel):
    """Days until the link expires: never (null), 1, 7 or 30."""

    days: Literal[1, 7, 30] | None


class BoardSettingsResponse(BaseModel):
    locked: bool
    editExpiresAt: datetime | None
    viewExpiresAt: datetime | None
    removedCount: int


@router.get("/board")
async def owner_board_settings(
    request: Request,
    board_id: Annotated[uuid.UUID, Depends(owner_board)],
) -> BoardSettingsResponse:
    async with request.app.state.pool.connection() as conn:
        settings = await boards_repo.load_settings(conn, board_id)
    if settings is None:
        raise HTTPException(status_code=404, detail=_NOT_FOUND)
    return BoardSettingsResponse(
        locked=settings.locked,
        editExpiresAt=settings.edit_expires_at,
        viewExpiresAt=settings.view_expires_at,
        removedCount=settings.removed_count,
    )


@router.post("/links/{link}/replace")
async def replace_link(
    request: Request,
    link: Literal["edit", "view"],
    board_id: Annotated[uuid.UUID, Depends(owner_board)],
) -> dict[str, str]:
    """Give `link` a new secret. The old one stops at once; its connections are disconnected."""
    new = new_secret()
    await request.app.state.live_boards.replace_link(board_id, link, hash_secret(new))
    return {"secret": new}


@router.put("/links/{link}/expiry")
async def set_link_expiry(
    request: Request,
    body: ExpiryRequest,
    link: Literal["edit", "view"],
    board_id: Annotated[uuid.UUID, Depends(owner_board)],
) -> dict[str, datetime | None]:
    expires_at = await request.app.state.live_boards.set_expiry(board_id, link, body.days)
    return {"expiresAt": expires_at}


class RemoveRequest(BaseModel):
    """`byBrowser`: the Owner's own browser ID, whose tabs are never removed."""

    byBrowser: str | None = None


@router.post("/participants/{client_id}/remove")
async def remove_participant(
    request: Request,
    client_id: int,
    board_id: Annotated[uuid.UUID, Depends(owner_board)],
    body: RemoveRequest | None = None,
) -> dict[str, bool]:
    """Disconnect the Participant with this Presence client ID, and keep its browser out.

    404 when no connection on the Board has that client ID (it may have left); 409 for the Owner's
    own tabs (the Owner link, or the browser in `byBrowser`). `keptOut` is false for a connection
    that sent no browser ID: it is only disconnected.
    """
    try:
        kept_out = await request.app.state.live_boards.remove_participant(
            board_id, client_id, body.byBrowser if body else None
        )
    except ParticipantMissing:
        raise HTTPException(status_code=404, detail="No such Participant") from None
    except ParticipantIsOwner:
        raise HTTPException(status_code=409, detail="The Owner cannot be removed") from None
    return {"keptOut": kept_out}


@router.delete("/removals")
async def clear_removals(
    request: Request,
    board_id: Annotated[uuid.UUID, Depends(owner_board)],
) -> dict[str, int]:
    """Let every removed browser open the Board again (with a link it holds)."""
    count = await request.app.state.live_boards.clear_removals(board_id)
    return {"cleared": count}


@router.delete("/board", status_code=204)
async def delete_board(
    request: Request,
    board_id: Annotated[uuid.UUID, Depends(owner_board)],
) -> None:
    """Delete the Board and everything in it. Every connection gets reason deleted."""
    await request.app.state.live_boards.delete_board(board_id)
