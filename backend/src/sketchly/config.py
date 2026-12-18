"""Runtime configuration read from environment variables."""

import os
from dataclasses import dataclass

DEFAULT_DATABASE_URL = "postgresql://postgres:postgres@localhost:5432/sketchly"
DEFAULT_CORS_ORIGINS = "http://localhost:5173"
DEFAULT_FLUSH_INTERVAL_SECONDS = 1.0
DEFAULT_COMPACTION_THRESHOLD = 500
DEFAULT_MAX_BOARD_BYTES = 40 * 1024 * 1024
DEFAULT_MAX_PARTICIPANTS = 10
DEFAULT_DB_SIZE_LIMIT_BYTES = 800 * 1024 * 1024
DEFAULT_DB_SIZE_CACHE_SECONDS = 30.0
# How often live Boards are checked for expired links (EXPIRY_CHECK_SECONDS).
DEFAULT_EXPIRY_CHECK_SECONDS = 60.0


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
    # Largest encoded full state a Board may have (MAX_BOARD_BYTES).
    max_board_bytes: int = DEFAULT_MAX_BOARD_BYTES
    # Concurrent connections (Editors and Viewers) allowed on one Board (MAX_PARTICIPANTS).
    max_participants: int = DEFAULT_MAX_PARTICIPANTS
    # Board creation pauses once the database is larger than this (DB_SIZE_LIMIT_BYTES).
    db_size_limit_bytes: int = DEFAULT_DB_SIZE_LIMIT_BYTES
    # How long a database size reading is reused (DB_SIZE_CACHE_SECONDS).
    db_size_cache_seconds: float = DEFAULT_DB_SIZE_CACHE_SECONDS
    # How often sessions are checked for links that have expired (EXPIRY_CHECK_SECONDS).
    expiry_check_seconds: float = DEFAULT_EXPIRY_CHECK_SECONDS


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
        max_board_bytes=int(os.environ.get("MAX_BOARD_BYTES", DEFAULT_MAX_BOARD_BYTES)),
        max_participants=int(os.environ.get("MAX_PARTICIPANTS", DEFAULT_MAX_PARTICIPANTS)),
        db_size_limit_bytes=int(os.environ.get("DB_SIZE_LIMIT_BYTES", DEFAULT_DB_SIZE_LIMIT_BYTES)),
        db_size_cache_seconds=float(
            os.environ.get("DB_SIZE_CACHE_SECONDS", DEFAULT_DB_SIZE_CACHE_SECONDS)
        ),
        expiry_check_seconds=float(
            os.environ.get("EXPIRY_CHECK_SECONDS", DEFAULT_EXPIRY_CHECK_SECONDS)
        ),
    )
