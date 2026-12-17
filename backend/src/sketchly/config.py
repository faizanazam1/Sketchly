"""Runtime configuration read from environment variables."""

import os
from dataclasses import dataclass

DEFAULT_DATABASE_URL = "postgresql://postgres:postgres@localhost:5432/sketchly"
DEFAULT_CORS_ORIGINS = "http://localhost:5173"


@dataclass(frozen=True)
class Settings:
    database_url: str
    cors_origins: list[str]


def load_settings() -> Settings:
    origins = os.environ.get("CORS_ORIGINS", DEFAULT_CORS_ORIGINS)
    return Settings(
        database_url=os.environ.get("DATABASE_URL", DEFAULT_DATABASE_URL),
        cors_origins=[o.strip() for o in origins.split(",") if o.strip()],
    )
