"""Database URL handling for hosted Postgres (Neon) and the Alembic driver."""

import pytest
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url

from sketchly.config import load_settings, sqlalchemy_url

NEON_URL = (
    "postgres://app:secret@ep-cool-name-123.us-east-2.aws.neon.tech/sketchly"
    "?sslmode=require&channel_binding=require"
)


@pytest.mark.parametrize("scheme", ["postgres://", "postgresql://"])
def test_plain_urls_use_the_psycopg_driver(scheme: str) -> None:
    url = sqlalchemy_url(f"{scheme}user:pw@db.example:5432/sketchly")
    assert url == "postgresql+psycopg://user:pw@db.example:5432/sketchly"


def test_query_parameters_survive_the_conversion() -> None:
    parsed = make_url(sqlalchemy_url(NEON_URL))
    assert parsed.drivername == "postgresql+psycopg"
    assert parsed.host == "ep-cool-name-123.us-east-2.aws.neon.tech"
    assert parsed.database == "sketchly"
    assert parsed.query == {"sslmode": "require", "channel_binding": "require"}


def test_converted_neon_url_builds_an_engine_without_connecting() -> None:
    engine = create_engine(sqlalchemy_url(NEON_URL))
    assert engine.dialect.driver == "psycopg"
    engine.dispose()


def test_other_schemes_are_left_alone() -> None:
    assert sqlalchemy_url("postgresql+psycopg://u@h/d") == "postgresql+psycopg://u@h/d"


def test_settings_read_database_url_from_the_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", NEON_URL)
    assert load_settings().database_url == NEON_URL
