"""Boards, snapshots and the update log, as raw SQL (see docs/implementation.md)."""

from collections.abc import Sequence

from alembic import op

revision: str = "0002_boards"
down_revision: str | None = "0001_baseline"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UPGRADE_STATEMENTS = [
    """
    CREATE TABLE boards (
        id uuid PRIMARY KEY,
        edit_hash text NOT NULL UNIQUE,
        view_hash text NOT NULL UNIQUE,
        owner_hash text NOT NULL UNIQUE,
        edit_expires_at timestamptz NULL,
        view_expires_at timestamptz NULL,
        locked boolean NOT NULL DEFAULT false,
        size_bytes bigint NOT NULL DEFAULT 0,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
    )
    """,
    """
    CREATE TABLE snapshots (
        board_id uuid PRIMARY KEY REFERENCES boards (id) ON DELETE CASCADE,
        state bytea NOT NULL,
        size_bytes bigint NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
    )
    """,
    """
    CREATE TABLE update_log (
        board_id uuid NOT NULL REFERENCES boards (id) ON DELETE CASCADE,
        seq bigserial NOT NULL,
        "update" bytea NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (board_id, seq)
    )
    """,
]


def upgrade() -> None:
    for statement in UPGRADE_STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS update_log")
    op.execute("DROP TABLE IF EXISTS snapshots")
    op.execute("DROP TABLE IF EXISTS boards")
