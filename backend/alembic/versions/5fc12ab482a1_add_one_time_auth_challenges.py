"""Add persisted one-time authentication challenges."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "5fc12ab482a1"
down_revision: Union[str, Sequence[str], None] = "d4a0b3e8c1f2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "auth_otp_challenges",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("target_hash", sa.String(length=64), nullable=False),
        sa.Column("purpose", sa.String(length=40), nullable=False),
        sa.Column("otp_hash", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attempts", sa.Integer(), server_default="0", nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "attempts >= 0",
            name="ck_auth_otp_challenges_attempts_nonnegative",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_auth_otp_challenges_token_hash",
        "auth_otp_challenges",
        ["token_hash"],
        unique=True,
    )
    op.create_index(
        "ix_auth_otp_challenges_target_hash",
        "auth_otp_challenges",
        ["target_hash"],
        unique=False,
    )
    op.create_index(
        "ix_auth_otp_challenges_expires_at",
        "auth_otp_challenges",
        ["expires_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_auth_otp_challenges_expires_at", table_name="auth_otp_challenges")
    op.drop_index("ix_auth_otp_challenges_target_hash", table_name="auth_otp_challenges")
    op.drop_index("ix_auth_otp_challenges_token_hash", table_name="auth_otp_challenges")
    op.drop_table("auth_otp_challenges")
