"""Browsers the Owner removed from a Board, as raw SQL (see docs/implementation.md)."""

from collections.abc import Sequence

from alembic import op

revision: str = "0003_removals"
down_revision: str | None = "0002_boards"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE board_removals (
            board_id uuid NOT NULL REFERENCES boards (id) ON DELETE CASCADE,
            browser_id text NOT NULL,
            removed_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (board_id, browser_id)
        )
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS board_removals")
