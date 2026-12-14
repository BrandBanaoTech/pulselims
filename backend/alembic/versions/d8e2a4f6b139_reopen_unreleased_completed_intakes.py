"""Reopen legacy completed intakes that have no released report."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d8e2a4f6b139"
down_revision: Union[str, Sequence[str], None] = "c5a1d9e7b430"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        sa.text(
            """
            UPDATE intakes
            SET status = 'PROCESSING'
            WHERE status = 'COMPLETED'
              AND is_deleted = false
              AND NOT EXISTS (
                  SELECT 1
                  FROM lab_reports
                  WHERE lab_reports.intake_id = intakes.id
                    AND lab_reports.status = 'released'
              )
            """
        )
    )


def downgrade() -> None:
    # The previous state cannot be inferred safely.
    pass
