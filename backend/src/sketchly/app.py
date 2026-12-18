"""FastAPI application for Sketchly."""

import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import cast

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from psycopg_pool import AsyncConnectionPool

from sketchly import boards_repo
from sketchly.config import Settings, load_settings
from sketchly.db import create_pool
from sketchly.live import LiveBoards
from sketchly.owner import router as owner_router
from sketchly.secrets_util import hash_secret, new_secret
from sketchly.storage import StorageGate
from sketchly.ws import router as ws_router


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings if settings is not None else load_settings()
    pool = create_pool(settings.database_url)
    storage = StorageGate(
        pool,
        limit_bytes=settings.db_size_limit_bytes,
        cache_seconds=settings.db_size_cache_seconds,
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        await pool.open()
        live_boards = LiveBoards(
            pool,
            flush_interval_seconds=settings.flush_interval_seconds,
            compaction_threshold=settings.compaction_threshold,
            max_board_bytes=settings.max_board_bytes,
            max_participants=settings.max_participants,
            expiry_check_seconds=settings.expiry_check_seconds,
        )
        app.state.pool = pool
        app.state.live_boards = live_boards
        app.state.storage = storage
        live_boards.start()
        try:
            yield
        finally:
            await live_boards.stop()
            await pool.close()

    app = FastAPI(title="Sketchly", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(ws_router)
    app.include_router(owner_router)

    @app.get("/api/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.post("/api/boards", status_code=201, response_model=None)
    async def create_board(request: Request) -> dict[str, str] | JSONResponse:
        gate = cast(StorageGate, request.app.state.storage)
        if await gate.creation_paused():
            return JSONResponse(status_code=503, content={"error": "storage_full"})
        board_id = uuid.uuid4()
        edit_secret, view_secret, owner_secret = new_secret(), new_secret(), new_secret()
        pool = cast(AsyncConnectionPool, request.app.state.pool)
        async with pool.connection() as conn:
            await boards_repo.insert_board(
                conn,
                board_id,
                edit_hash=hash_secret(edit_secret),
                view_hash=hash_secret(view_secret),
                owner_hash=hash_secret(owner_secret),
            )
        return {
            "boardId": str(board_id),
            "editSecret": edit_secret,
            "viewSecret": view_secret,
            "ownerSecret": owner_secret,
        }

    return app


app = create_app()
