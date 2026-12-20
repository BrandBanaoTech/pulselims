"""Track active report reviewers.

Revision ID: f1c4d7a92b61
Revises: e95b4a7c61d2
Create Date: 2026-12-20
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "f1c4d7a92b61"
down_revision: Union[str, Sequence[str], None] = "e95b4a7c61d2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "report_review_presence",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("lab_id", sa.Uuid(), nullable=False),
        sa.Column("report_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("session_id", sa.Uuid(), nullable=False),
        sa.Column(
            "last_seen_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["lab_id"], ["labs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["report_id"], ["lab_reports.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "report_id",
            "user_id",
            "session_id",
            name="uq_report_review_presence_session",
        ),
    )
    op.create_index(
        "ix_report_review_presence_active",
        "report_review_presence",
        ["lab_id", "report_id", "last_seen_at"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_report_review_presence_active",
        table_name="report_review_presence",
    )
    op.drop_table("report_review_presence")
