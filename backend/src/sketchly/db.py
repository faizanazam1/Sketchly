"""Postgres connection pool lifecycle (psycopg 3, async, plain SQL)."""

from psycopg_pool import AsyncConnectionPool


def create_pool(database_url: str) -> AsyncConnectionPool:
    """Build a pool that is not yet open; the app opens it in its lifespan."""
    return AsyncConnectionPool(conninfo=database_url, min_size=1, max_size=10, open=False)
