"""Add invitation attempt tracking and lab access audit history."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f1a6c8d3e902"
down_revision: Union[str, Sequence[str], None] = "e4f9a2c6b781"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("lab_memberships") as batch_op:
        batch_op.add_column(
            sa.Column("otp_attempts", sa.Integer(), nullable=False, server_default="0")
        )
        batch_op.add_column(
            sa.Column(
                "account_setup_required",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            )
        )

    op.create_table(
        "lab_access_audit_logs",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("lab_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("actor_user_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("target_user_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("action", sa.String(length=64), nullable=False),
        sa.Column("details", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["actor_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["lab_id"], ["labs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["target_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_lab_access_audit_lab_created",
        "lab_access_audit_logs",
        ["lab_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_lab_access_audit_lab_created", table_name="lab_access_audit_logs")
    op.drop_table("lab_access_audit_logs")
    with op.batch_alter_table("lab_memberships") as batch_op:
        batch_op.drop_column("account_setup_required")
        batch_op.drop_column("otp_attempts")
