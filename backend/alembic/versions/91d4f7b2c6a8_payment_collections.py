"""Record payment collections for audit and analytics."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "91d4f7b2c6a8"
down_revision: Union[str, Sequence[str], None] = "f7c3d1a9b206"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "payment_collections",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("lab_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("intake_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("collected_by_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("amount", sa.Numeric(10, 2), nullable=False),
        sa.Column("payment_method", sa.String(length=32), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "amount > 0",
            name="ck_payment_collections_positive_amount",
        ),
        sa.ForeignKeyConstraint(["lab_id"], ["labs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["intake_id"], ["intakes.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["collected_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_payment_collections_lab_created",
        "payment_collections",
        ["lab_id", "created_at"],
    )
    op.create_index(
        "ix_payment_collections_intake_created",
        "payment_collections",
        ["intake_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_payment_collections_intake_created", table_name="payment_collections")
    op.drop_index("ix_payment_collections_lab_created", table_name="payment_collections")
    op.drop_table("payment_collections")
