"""Persist lab report template selection and print options.

Revision ID: c8d4e7a12b90
Revises: b7a1c9d4e2f6
Create Date: 2026-12-12
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c8d4e7a12b90"
down_revision: Union[str, Sequence[str], None] = "b7a1c9d4e2f6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "labs",
        sa.Column("report_template_settings", sa.JSON(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("labs", "report_template_settings")
