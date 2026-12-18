"""Owner endpoints over HTTP: the Owner secret authorises them, and lock state is stored."""

import logging
from collections.abc import Iterator

import psycopg
import pytest
from fastapi.testclient import TestClient

from sketchly.app import create_app
from sketchly.config import Settings

LOCK = "/api/owner/lock"
UNLOCK = "/api/owner/unlock"


@pytest.fixture
def client(migrated_database: str) -> Iterator[TestClient]:
    settings = Settings(database_url=migrated_database, cors_origins=["http://localhost:5173"])
    with TestClient(create_app(settings)) as test_client:
        yield test_client


def _create(client: TestClient) -> dict[str, str]:
    response = client.post("/api/boards")
    assert response.status_code == 201
    body: dict[str, str] = response.json()
    return body


def _stored_locked(database_url: str, board_id: str) -> bool:
    with psycopg.connect(database_url) as conn:
        row = conn.execute("SELECT locked FROM boards WHERE id = %s", (board_id,)).fetchone()
    assert row is not None
    return bool(row[0])


@pytest.mark.parametrize("path", [LOCK, UNLOCK])
def test_missing_owner_secret_is_401(client: TestClient, path: str) -> None:
    _create(client)
    assert client.post(path).status_code == 401


@pytest.mark.parametrize("header", ["Basic abc", "Bearer", "Bearer   ", "Token x"])
def test_malformed_authorization_is_401(client: TestClient, header: str) -> None:
    _create(client)
    response = client.post(LOCK, headers={"Authorization": header})
    assert response.status_code == 401


def test_unknown_secret_is_404(client: TestClient) -> None:
    _create(client)
    response = client.post(LOCK, headers={"Authorization": "Bearer not-a-real-secret"})
    assert response.status_code == 404


def test_edit_and_view_secrets_do_not_authorise_owner_actions(client: TestClient) -> None:
    body = _create(client)
    for key in ("editSecret", "viewSecret"):
        for path in (LOCK, UNLOCK):
            response = client.post(path, headers={"Authorization": f"Bearer {body[key]}"})
            assert response.status_code == 404, (key, path)


def test_wrong_secret_response_is_the_same_for_every_unknown_secret(client: TestClient) -> None:
    _create(client)
    first = client.post(LOCK, headers={"Authorization": "Bearer aaaa"})
    second = client.post(LOCK, headers={"Authorization": "Bearer bbbb"})
    assert (first.status_code, first.text) == (second.status_code, second.text)


def test_owner_lock_and_unlock_are_persisted(client: TestClient, migrated_database: str) -> None:
    body = _create(client)
    auth = {"Authorization": f"Bearer {body['ownerSecret']}"}

    locked = client.post(LOCK, headers=auth)
    assert locked.status_code == 200
    assert locked.json() == {"locked": True}
    assert _stored_locked(migrated_database, body["boardId"]) is True

    unlocked = client.post(UNLOCK, headers=auth)
    assert unlocked.status_code == 200
    assert unlocked.json() == {"locked": False}
    assert _stored_locked(migrated_database, body["boardId"]) is False


def test_owner_secret_never_appears_in_logs(
    client: TestClient, caplog: pytest.LogCaptureFixture, capsys: pytest.CaptureFixture[str]
) -> None:
    caplog.set_level(logging.DEBUG)
    body = _create(client)
    auth = {"Authorization": f"Bearer {body['ownerSecret']}"}
    client.post(LOCK, headers=auth)
    client.post(UNLOCK, headers={"Authorization": "Bearer wrong"})
    client.post(LOCK)
    client.post(UNLOCK, headers=auth)

    captured = caplog.text + capsys.readouterr().out + capsys.readouterr().err
    for key in ("editSecret", "viewSecret", "ownerSecret"):
        assert body[key] not in captured
