"""Owner actions on links and the Board itself: replace, expiry, settings and delete.

Authorisation and validation are checked here over HTTP. What happens to live connections is
checked through the WebSocket surface in frontend/tests/server/owner-links.test.ts.
"""

import logging
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import psycopg
import pytest
from fastapi.testclient import TestClient

from sketchly.app import create_app
from sketchly.config import Settings
from sketchly.secrets_util import hash_secret

LINKS = "/api/owner/links"
BOARD = "/api/owner/board"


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


def _auth(secret: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {secret}"}


def _row(database_url: str, board_id: str, columns: str) -> tuple[Any, ...]:
    with psycopg.connect(database_url) as conn:
        row = conn.execute(f"SELECT {columns} FROM boards WHERE id = %s", (board_id,)).fetchone()
    assert row is not None
    return tuple(row)


def _count(database_url: str, table: str, board_id: str) -> int:
    key = "id" if table == "boards" else "board_id"
    with psycopg.connect(database_url) as conn:
        row = conn.execute(f"SELECT count(*) FROM {table} WHERE {key} = %s", (board_id,)).fetchone()
    assert row is not None
    return int(row[0])


OWNER_ENDPOINTS = [
    ("GET", BOARD, None),
    ("POST", f"{LINKS}/edit/replace", None),
    ("POST", f"{LINKS}/view/replace", None),
    ("PUT", f"{LINKS}/edit/expiry", {"days": 7}),
    ("PUT", f"{LINKS}/view/expiry", {"days": 7}),
    ("POST", "/api/owner/participants/1/remove", None),
    ("DELETE", "/api/owner/removals", None),
    ("DELETE", BOARD, None),
]


@pytest.mark.parametrize(("method", "path", "body"), OWNER_ENDPOINTS)
def test_missing_owner_secret_is_401(
    client: TestClient, method: str, path: str, body: dict[str, Any] | None
) -> None:
    _create(client)
    response = client.request(method, path, json=body)
    assert response.status_code == 401


@pytest.mark.parametrize(("method", "path", "body"), OWNER_ENDPOINTS)
def test_edit_view_and_unknown_secrets_are_404(
    client: TestClient, method: str, path: str, body: dict[str, Any] | None
) -> None:
    created = _create(client)
    for header in (
        _auth(created["editSecret"]),
        _auth(created["viewSecret"]),
        _auth("not-a-real-secret"),
    ):
        response = client.request(method, path, json=body, headers=header)
        assert response.status_code == 404, (path, header)
        assert response.text == '{"detail":"Not Found"}'


@pytest.mark.parametrize("days", [0, 2, 365, -1])
def test_expiry_accepts_only_never_1_7_or_30_days(client: TestClient, days: int) -> None:
    body = _create(client)
    response = client.put(
        f"{LINKS}/edit/expiry", json={"days": days}, headers=_auth(body["ownerSecret"])
    )
    assert response.status_code == 422


def test_expiry_body_must_name_days(client: TestClient) -> None:
    body = _create(client)
    response = client.put(f"{LINKS}/edit/expiry", json={}, headers=_auth(body["ownerSecret"]))
    assert response.status_code == 422


def test_unknown_link_name_is_422(client: TestClient) -> None:
    body = _create(client)
    headers = _auth(body["ownerSecret"])
    assert client.post(f"{LINKS}/owner/replace", headers=headers).status_code == 422
    assert client.put(f"{LINKS}/owner/expiry", json={"days": 1}, headers=headers).status_code == 422


def test_replace_returns_new_secret_and_stores_only_its_hash(
    client: TestClient, migrated_database: str
) -> None:
    body = _create(client)
    old_hash = hash_secret(body["editSecret"])

    response = client.post(f"{LINKS}/edit/replace", headers=_auth(body["ownerSecret"]))
    assert response.status_code == 200
    new_secret = response.json()["secret"]
    assert new_secret != body["editSecret"]

    (edit_hash, view_hash) = _row(migrated_database, body["boardId"], "edit_hash, view_hash")
    assert edit_hash == hash_secret(new_secret)
    assert edit_hash != old_hash
    assert view_hash == hash_secret(body["viewSecret"])
    with psycopg.connect(migrated_database) as conn:
        found = conn.execute("SELECT count(*) FROM boards WHERE edit_hash = %s", (old_hash,))
        assert found.fetchone() == (0,)


def test_replaced_link_is_refused_and_the_new_one_works(client: TestClient) -> None:
    body = _create(client)
    owner = _auth(body["ownerSecret"])
    new_secret = client.post(f"{LINKS}/edit/replace", headers=owner).json()["secret"]

    # Old secret: nothing matches it any more, so it is not found.
    assert client.post("/api/owner/lock", headers=_auth(body["editSecret"])).status_code == 404
    # The View link is untouched by replacing the Edit link.
    assert client.post("/api/owner/lock", headers=_auth(body["viewSecret"])).status_code == 404
    # The new secret is a link, not an Owner secret, so Owner actions still refuse it.
    assert client.post("/api/owner/lock", headers=_auth(new_secret)).status_code == 404
    assert client.post("/api/owner/lock", headers=owner).status_code == 200


def test_replace_view_link_returns_a_new_view_secret(
    client: TestClient, migrated_database: str
) -> None:
    body = _create(client)
    response = client.post(f"{LINKS}/view/replace", headers=_auth(body["ownerSecret"]))
    assert response.status_code == 200
    (view_hash,) = _row(migrated_database, body["boardId"], "view_hash")
    assert view_hash == hash_secret(response.json()["secret"])


def test_expiry_is_stored_per_link_and_can_be_cleared(
    client: TestClient, migrated_database: str
) -> None:
    body = _create(client)
    owner = _auth(body["ownerSecret"])

    before = datetime.now(UTC)
    response = client.put(f"{LINKS}/edit/expiry", json={"days": 7}, headers=owner)
    assert response.status_code == 200
    expires_at = datetime.fromisoformat(response.json()["expiresAt"])
    assert (
        timedelta(days=7) - timedelta(minutes=1)
        <= expires_at - before
        <= timedelta(days=7, minutes=1)
    )

    settings = client.get(BOARD, headers=owner).json()
    assert settings["locked"] is False
    assert settings["editExpiresAt"] is not None
    assert settings["viewExpiresAt"] is None

    stored = _row(migrated_database, body["boardId"], "edit_expires_at, view_expires_at")
    assert stored[0] is not None and stored[1] is None

    cleared = client.put(f"{LINKS}/edit/expiry", json={"days": None}, headers=owner)
    assert cleared.status_code == 200
    assert cleared.json() == {"expiresAt": None}
    assert client.get(BOARD, headers=owner).json()["editExpiresAt"] is None


def test_owner_link_never_expires(client: TestClient, migrated_database: str) -> None:
    body = _create(client)
    owner = _auth(body["ownerSecret"])
    client.put(f"{LINKS}/edit/expiry", json={"days": 1}, headers=owner)
    client.put(f"{LINKS}/view/expiry", json={"days": 1}, headers=owner)
    assert client.post("/api/owner/lock", headers=owner).status_code == 200
    stored = _row(migrated_database, body["boardId"], "edit_expires_at, view_expires_at")
    assert stored[0] is not None and stored[1] is not None


def test_delete_removes_the_board_snapshot_and_log(
    client: TestClient, migrated_database: str
) -> None:
    body = _create(client)
    board_id = body["boardId"]
    with psycopg.connect(migrated_database, autocommit=True) as conn:
        conn.execute(
            "INSERT INTO snapshots (board_id, state, size_bytes) VALUES (%s, %s, %s)",
            (board_id, b"\x00", 1),
        )
        conn.execute(
            'INSERT INTO update_log (board_id, "update") VALUES (%s, %s)', (board_id, b"\x00\x00")
        )
    assert _count(migrated_database, "snapshots", board_id) == 1
    assert _count(migrated_database, "update_log", board_id) == 1

    response = client.delete(BOARD, headers=_auth(body["ownerSecret"]))
    assert response.status_code == 204

    assert _count(migrated_database, "boards", board_id) == 0
    assert _count(migrated_database, "snapshots", board_id) == 0
    assert _count(migrated_database, "update_log", board_id) == 0
    assert client.post("/api/owner/lock", headers=_auth(body["ownerSecret"])).status_code == 404


def test_owner_settings_report_lock_and_expiries(client: TestClient) -> None:
    body = _create(client)
    owner = _auth(body["ownerSecret"])
    assert client.get(BOARD, headers=owner).json() == {
        "locked": False,
        "editExpiresAt": None,
        "viewExpiresAt": None,
        "removedCount": 0,
    }
    client.post("/api/owner/lock", headers=owner)
    assert client.get(BOARD, headers=owner).json()["locked"] is True


def test_owner_secret_never_appears_in_logs(
    client: TestClient, caplog: pytest.LogCaptureFixture, capsys: pytest.CaptureFixture[str]
) -> None:
    caplog.set_level(logging.DEBUG)
    body = _create(client)
    owner = _auth(body["ownerSecret"])
    new_edit = client.post(f"{LINKS}/edit/replace", headers=owner).json()["secret"]
    client.put(f"{LINKS}/view/expiry", json={"days": 30}, headers=owner)
    client.get(BOARD, headers=owner)
    client.delete(BOARD, headers={"Authorization": "Bearer wrong"})

    captured = caplog.text + capsys.readouterr().out + capsys.readouterr().err
    for secret in (body["editSecret"], body["viewSecret"], body["ownerSecret"], new_edit):
        assert secret not in captured


def test_removing_a_participant_who_is_not_connected_is_404(client: TestClient) -> None:
    owner = _auth(_create(client)["ownerSecret"])
    response = client.post("/api/owner/participants/42/remove", headers=owner, json={})
    assert response.status_code == 404


def test_letting_removed_people_back_in_with_nobody_removed_clears_nothing(
    client: TestClient,
) -> None:
    owner = _auth(_create(client)["ownerSecret"])
    response = client.delete("/api/owner/removals", headers=owner)
    assert response.status_code == 200
    assert response.json() == {"cleared": 0}
