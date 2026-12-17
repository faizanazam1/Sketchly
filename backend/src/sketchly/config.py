"""Runtime configuration read from environment variables."""

import os
from dataclasses import dataclass

DEFAULT_DATABASE_URL = "postgresql://postgres:postgres@localhost:5432/sketchly"
DEFAULT_CORS_ORIGINS = "http://localhost:5173"
DEFAULT_FLUSH_INTERVAL_SECONDS = 1.0
DEFAULT_COMPACTION_THRESHOLD = 500


def sqlalchemy_url(database_url: str) -> str:
    """Return `database_url` with the psycopg 3 SQLAlchemy driver, keeping its query string.

    Hosted providers hand out `postgres://` or `postgresql://` URLs (Neon adds
    `?sslmode=require`). Only the scheme changes; the query parameters pass through.
    """
    for prefix in ("postgres://", "postgresql://"):
        if database_url.startswith(prefix):
            return "postgresql+psycopg://" + database_url[len(prefix) :]
    return database_url


@dataclass(frozen=True)
class Settings:
    database_url: str
    cors_origins: list[str]
    flush_interval_seconds: float = DEFAULT_FLUSH_INTERVAL_SECONDS
    compaction_threshold: int = DEFAULT_COMPACTION_THRESHOLD


def load_settings() -> Settings:
    origins = os.environ.get("CORS_ORIGINS", DEFAULT_CORS_ORIGINS)
    return Settings(
        database_url=os.environ.get("DATABASE_URL", DEFAULT_DATABASE_URL),
        cors_origins=[o.strip() for o in origins.split(",") if o.strip()],
        flush_interval_seconds=float(
            os.environ.get("FLUSH_INTERVAL_SECONDS", DEFAULT_FLUSH_INTERVAL_SECONDS)
        ),
        compaction_threshold=int(
            os.environ.get("COMPACTION_THRESHOLD", DEFAULT_COMPACTION_THRESHOLD)
        ),
    )
