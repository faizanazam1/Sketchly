"""Owner actions: HTTP endpoints authorised by the Owner secret.

The Owner secret is sent in the header `Authorization: Bearer <ownerSecret>`, never in the URL.
A request without that header gets 401. Any other secret, unknown or an Edit or View secret, gets
the same 404, so the response never says whether a Board exists. Secrets are never logged.

New Owner actions go on `router` and use the `owner_board` dependency.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Request

from sketchly import boards_repo
from sketchly.secrets_util import hash_secret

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
