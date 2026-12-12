"""Allow labs to select active report parameters.

Revision ID: a1f2c3d4e5f6
Revises: d6c3a9e85f10
Create Date: 2026-12-12
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a1f2c3d4e5f6"
down_revision: Union[str, Sequence[str], None] = "d6c3a9e85f10"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "lab_test_parameter_overrides",
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
    )
    op.add_column(
        "lab_report_results",
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
    )


def downgrade() -> None:
    op.drop_column("lab_report_results", "is_active")
    op.drop_column("lab_test_parameter_overrides", "is_active")
