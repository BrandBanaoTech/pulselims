"""Support Google-linked accounts without a mandatory phone number.

Revision ID: d2e7a4c91f63
Revises: c8d4e7a12b90
Create Date: 2026-12-12
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d2e7a4c91f63"
down_revision: Union[str, Sequence[str], None] = "c8d4e7a12b90"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch_op:
        batch_op.alter_column(
            "mobile",
            existing_type=sa.String(length=20),
            nullable=True,
        )
        batch_op.add_column(sa.Column("google_sub", sa.String(length=255), nullable=True))
        batch_op.create_index("ix_users_google_sub", ["google_sub"], unique=True)


def downgrade() -> None:
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_index("ix_users_google_sub")
        batch_op.drop_column("google_sub")
        batch_op.alter_column(
            "mobile",
            existing_type=sa.String(length=20),
            nullable=False,
        )
