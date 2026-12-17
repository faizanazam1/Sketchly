"""Shared test fixtures.

`throwaway_database` creates a uniquely named Postgres database, yields its URL
and drops it afterwards. `migrated_database` does the same and also runs
`alembic upgrade head` against it, so later tickets can reuse either fixture.
"""

import os
import uuid
from collections.abc import Iterator
from pathlib import Path

import psycopg
import pytest
from alembic.config import Config

from alembic import command

BACKEND_DIR = Path(__file__).resolve().parent.parent
DEFAULT_ADMIN_URL = "postgresql://postgres:postgres@localhost:5432/postgres"


def _admin_url() -> str:
    return os.environ.get("TEST_DATABASE_URL", DEFAULT_ADMIN_URL)


def _with_dbname(url: str, dbname: str) -> str:
    """Return `url` with its database path segment replaced by `dbname`."""
    base, _, query = url.partition("?")
    prefix, _, _ = base.rpartition("/")
    return f"{prefix}/{dbname}" + (f"?{query}" if query else "")


@pytest.fixture
def throwaway_database() -> Iterator[str]:
    """Yield the URL of a fresh, empty Postgres database that is dropped afterwards."""
    admin_url = _admin_url()
    name = f"sketchly_test_{uuid.uuid4().hex[:12]}"
    with psycopg.connect(admin_url, autocommit=True) as admin:
        admin.execute(f'CREATE DATABASE "{name}"')
    try:
        yield _with_dbname(admin_url, name)
    finally:
        with psycopg.connect(admin_url, autocommit=True) as admin:
            admin.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')


def alembic_config(database_url: str) -> Config:
    """Alembic config pointing at `database_url` (psycopg 3 driver)."""
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    sqlalchemy_url = database_url
    if sqlalchemy_url.startswith("postgresql://"):
        sqlalchemy_url = "postgresql+psycopg://" + sqlalchemy_url[len("postgresql://") :]
    config.set_main_option("sqlalchemy.url", sqlalchemy_url)
    return config


@pytest.fixture
def migrated_database(throwaway_database: str) -> Iterator[str]:
    """Yield a throwaway database that has `alembic upgrade head` applied."""
    command.upgrade(alembic_config(throwaway_database), "head")
    yield throwaway_database
