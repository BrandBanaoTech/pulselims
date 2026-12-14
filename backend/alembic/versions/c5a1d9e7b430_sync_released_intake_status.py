"""Mark intakes complete when a released report already exists."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c5a1d9e7b430"
down_revision: Union[str, Sequence[str], None] = "b2d8e6a14c30"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        sa.text(
            """
            UPDATE intakes
            SET status = 'COMPLETED'
            WHERE status IN ('REGISTERED', 'SAMPLE_COLLECTED', 'PROCESSING')
              AND EXISTS (
                  SELECT 1
                  FROM lab_reports
                  WHERE lab_reports.intake_id = intakes.id
                    AND lab_reports.status = 'released'
              )
            """
        )
    )


def downgrade() -> None:
    # Status cannot be safely reverted after it has advanced.
    pass
