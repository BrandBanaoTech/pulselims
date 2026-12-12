"""Use parameter activation as the single report visibility control.

Revision ID: b7a1c9d4e2f6
Revises: a1f2c3d4e5f6
Create Date: 2026-12-12
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b7a1c9d4e2f6"
down_revision: Union[str, Sequence[str], None] = "a1f2c3d4e5f6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_column("lab_test_parameter_overrides", "show_reference")


def downgrade() -> None:
    op.add_column(
        "lab_test_parameter_overrides",
        sa.Column("show_reference", sa.Boolean(), server_default=sa.true(), nullable=False),
    )
