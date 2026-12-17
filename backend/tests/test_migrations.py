import psycopg


def test_migrations_apply_to_throwaway_database(migrated_database: str) -> None:
    with psycopg.connect(migrated_database) as conn:
        row = conn.execute("SELECT version_num FROM alembic_version").fetchone()
    assert row == ("0001_baseline",)
