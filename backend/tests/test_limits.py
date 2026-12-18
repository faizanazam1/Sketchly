"""Size limits: Board creation paused by database size, and updates at a Board's size limit."""

import json
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pycrdt import Doc, Map, create_update_message

from sketchly.app import create_app
from sketchly.config import Settings


def _settings(database_url: str, **overrides: Any) -> Settings:
    base: dict[str, Any] = {"database_url": database_url, "cors_origins": ["http://localhost:5173"]}
    return Settings(**(base | overrides))


def test_creation_is_refused_above_the_database_threshold(migrated_database: str) -> None:
    settings = _settings(migrated_database, db_size_limit_bytes=1)
    with TestClient(create_app(settings)) as client:
        response = client.post("/api/boards")
    assert response.status_code == 503
    assert response.json() == {"error": "storage_full"}


def test_creation_is_allowed_below_the_database_threshold(migrated_database: str) -> None:
    settings = _settings(migrated_database, db_size_limit_bytes=10**12)
    with TestClient(create_app(settings)) as client:
        response = client.post("/api/boards")
    assert response.status_code == 201


def _next_text(ws: Any) -> dict[str, Any]:
    """The next text (JSON control) frame; binary sync and awareness frames are skipped."""
    while True:
        message = ws.receive()
        assert message["type"] == "websocket.send", message
        if message.get("text") is not None:
            parsed: dict[str, Any] = json.loads(message["text"])
            return parsed


@pytest.fixture
def at_limit_updates() -> tuple[bytes, bytes, int]:
    """Two Editor updates, and the Board size after the first one (the limit used in the test)."""
    author: Doc[Any] = Doc()
    shapes: Any = author.get("shapes", type=Map)
    shapes["first"] = 1
    first = author.get_update()
    limit = len(author.get_update())
    before_second = author.get_state()
    shapes["second"] = 2
    second = author.get_update(before_second)
    return first, second, limit


def test_update_reaching_the_limit_reports_overlimit_and_the_next_is_refused(
    migrated_database: str, at_limit_updates: tuple[bytes, bytes, int]
) -> None:
    first, second, limit = at_limit_updates
    settings = _settings(migrated_database, max_board_bytes=limit)
    with TestClient(create_app(settings)) as client:
        body = client.post("/api/boards").json()
        with client.websocket_connect("/api/ws") as ws:
            ws.send_text(json.dumps({"type": "auth", "secret": body["editSecret"]}))
            assert _next_text(ws)["overLimit"] is False

            ws.send_bytes(create_update_message(first))
            assert _next_text(ws) == {"type": "overLimit", "overLimit": True}

            ws.send_bytes(create_update_message(second))
            assert _next_text(ws) == {"type": "refused", "reason": "too_large"}

            with client.websocket_connect("/api/ws") as other:
                other.send_text(json.dumps({"type": "auth", "secret": body["viewSecret"]}))
                assert _next_text(other)["overLimit"] is True
