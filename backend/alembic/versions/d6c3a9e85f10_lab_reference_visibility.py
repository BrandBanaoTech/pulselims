"""Allow lab-specific reference interval visibility.

Revision ID: d6c3a9e85f10
Revises: 9a1f63c2b704
Create Date: 2026-12-12
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d6c3a9e85f10"
down_revision: Union[str, Sequence[str], None] = "9a1f63c2b704"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "lab_test_parameter_overrides",
        sa.Column("show_reference", sa.Boolean(), server_default=sa.true(), nullable=False),
    )
    op.add_column(
        "lab_report_results",
        sa.Column("show_reference", sa.Boolean(), server_default=sa.true(), nullable=False),
    )


def downgrade() -> None:
    op.drop_column("lab_report_results", "show_reference")
    op.drop_column("lab_test_parameter_overrides", "show_reference")
