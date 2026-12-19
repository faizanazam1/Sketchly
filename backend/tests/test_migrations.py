import psycopg


def test_migrations_apply_to_throwaway_database(migrated_database: str) -> None:
    with psycopg.connect(migrated_database) as conn:
        row = conn.execute("SELECT version_num FROM alembic_version").fetchone()
        tables = conn.execute(
            "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'"
        ).fetchall()
    assert row == ("0003_removals",)
    assert {"boards", "snapshots", "update_log", "board_removals"} <= {t for (t,) in tables}
