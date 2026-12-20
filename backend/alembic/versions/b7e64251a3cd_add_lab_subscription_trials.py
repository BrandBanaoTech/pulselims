"""Add a time-limited trial window to each laboratory."""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "b7e64251a3cd"
down_revision: Union[str, Sequence[str], None] = "f1c4d7a92b61"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "labs",
        sa.Column("trial_started_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "labs",
        sa.Column("trial_ends_at", sa.DateTime(timezone=True), nullable=True),
    )

    connection = op.get_bind()
    if connection.dialect.name == "postgresql":
        connection.execute(
            sa.text(
                "UPDATE labs SET trial_started_at = CURRENT_TIMESTAMP, "
                "trial_ends_at = CURRENT_TIMESTAMP + INTERVAL '14 days'"
            )
        )
    else:
        connection.execute(
            sa.text(
                "UPDATE labs SET trial_started_at = CURRENT_TIMESTAMP, "
                "trial_ends_at = datetime(CURRENT_TIMESTAMP, '+14 days')"
            )
        )

def downgrade() -> None:
    op.drop_column("labs", "trial_ends_at")
    op.drop_column("labs", "trial_started_at")
