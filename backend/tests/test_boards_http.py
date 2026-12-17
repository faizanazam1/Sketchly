"""Public HTTP surface for Boards: creating a Board and what is stored about it."""

import logging
import re
from collections.abc import Iterator

import psycopg
import pytest
from fastapi.testclient import TestClient

from sketchly.app import create_app
from sketchly.config import Settings
from sketchly.secrets_util import hash_secret

SECRET_KEYS = ("editSecret", "viewSecret", "ownerSecret")


@pytest.fixture
def client(migrated_database: str) -> Iterator[TestClient]:
    settings = Settings(database_url=migrated_database, cors_origins=["http://localhost:5173"])
    with TestClient(create_app(settings)) as test_client:
        yield test_client


def test_create_board_returns_id_and_three_distinct_secrets(client: TestClient) -> None:
    response = client.post("/api/boards")
    assert response.status_code == 201
    body = response.json()
    assert re.fullmatch(
        r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}", body["boardId"]
    )
    secrets = [body[key] for key in SECRET_KEYS]
    assert len(set(secrets)) == 3
    for secret in secrets:
        # 128-bit base64url without padding is 22 characters.
        assert re.fullmatch(r"[A-Za-z0-9_-]{22}", secret)


def test_database_holds_only_hashes_of_the_secrets(
    client: TestClient, migrated_database: str
) -> None:
    body = client.post("/api/boards").json()
    secrets = [body[key] for key in SECRET_KEYS]

    with psycopg.connect(migrated_database) as conn:
        rows = conn.execute("SELECT id, edit_hash, view_hash, owner_hash FROM boards").fetchall()
        stored_text = [str(value) for row in rows for value in row]
        hashes = conn.execute(
            "SELECT edit_hash, view_hash, owner_hash FROM boards WHERE id = %s",
            (body["boardId"],),
        ).fetchone()

    assert len(rows) == 1
    for secret in secrets:
        assert all(secret not in text for text in stored_text)
    assert hashes == tuple(hash_secret(secret) for secret in secrets)


def test_secrets_never_appear_in_logs(
    client: TestClient, caplog: pytest.LogCaptureFixture, capsys: pytest.CaptureFixture[str]
) -> None:
    caplog.set_level(logging.DEBUG)
    body = client.post("/api/boards").json()
    client.get("/api/health")

    captured = caplog.text + capsys.readouterr().out + capsys.readouterr().err
    for key in SECRET_KEYS:
        assert body[key] not in captured
