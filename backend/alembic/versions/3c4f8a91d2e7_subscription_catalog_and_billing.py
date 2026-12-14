"""Add manual subscription plans, coupons, and audit history."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "3c4f8a91d2e7"
down_revision: Union[str, Sequence[str], None] = "91d4f7b2c6a8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "subscription_plans",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("code", sa.String(length=48), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("monthly_price", sa.Numeric(10, 2), nullable=False),
        sa.Column("yearly_price", sa.Numeric(10, 2), nullable=False),
        sa.Column("features", sa.JSON(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("monthly_price >= 0", name="ck_subscription_plans_monthly_price"),
        sa.CheckConstraint("yearly_price >= 0", name="ck_subscription_plans_yearly_price"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
    )
    op.create_index("ix_subscription_plans_code", "subscription_plans", ["code"])
    op.create_index("ix_subscription_plans_is_active", "subscription_plans", ["is_active"])

    op.create_table(
        "subscription_coupons",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("code", sa.String(length=48), nullable=False),
        sa.Column("discount_type", sa.String(length=16), nullable=False),
        sa.Column("discount_value", sa.Numeric(10, 2), nullable=False),
        sa.Column("plan_id", sa.Uuid(as_uuid=True)),
        sa.Column("max_redemptions", sa.Integer()),
        sa.Column("redemption_count", sa.Integer(), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True)),
        sa.Column("ends_at", sa.DateTime(timezone=True)),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("discount_type IN ('percent', 'flat')", name="ck_subscription_coupons_type"),
        sa.CheckConstraint("discount_value > 0", name="ck_subscription_coupons_value"),
        sa.CheckConstraint("max_redemptions IS NULL OR max_redemptions > 0", name="ck_subscription_coupons_max_redemptions"),
        sa.CheckConstraint("redemption_count >= 0", name="ck_subscription_coupons_redemption_count"),
        sa.ForeignKeyConstraint(["plan_id"], ["subscription_plans.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
    )
    op.create_index("ix_subscription_coupons_code", "subscription_coupons", ["code"])
    op.create_index("ix_subscription_coupons_is_active", "subscription_coupons", ["is_active"])

    op.create_table(
        "lab_subscriptions",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("lab_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("plan_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("coupon_id", sa.Uuid(as_uuid=True)),
        sa.Column("requested_by_id", sa.Uuid(as_uuid=True)),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("payment_status", sa.String(length=16), nullable=False),
        sa.Column("billing_interval", sa.String(length=16), nullable=False),
        sa.Column("list_price", sa.Numeric(10, 2), nullable=False),
        sa.Column("discount_amount", sa.Numeric(10, 2), nullable=False),
        sa.Column("amount_due", sa.Numeric(10, 2), nullable=False),
        sa.Column("coupon_code", sa.String(length=48)),
        sa.Column("payment_reference", sa.String(length=160)),
        sa.Column("period_start", sa.DateTime(timezone=True)),
        sa.Column("period_end", sa.DateTime(timezone=True)),
        sa.Column("payment_marked_by_id", sa.Uuid(as_uuid=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("status IN ('pending_payment', 'active', 'past_due', 'cancelled', 'expired')", name="ck_lab_subscriptions_status"),
        sa.CheckConstraint("payment_status IN ('pending', 'paid', 'waived')", name="ck_lab_subscriptions_payment_status"),
        sa.CheckConstraint("billing_interval IN ('monthly', 'yearly')", name="ck_lab_subscriptions_interval"),
        sa.CheckConstraint("list_price >= 0", name="ck_lab_subscriptions_list_price"),
        sa.CheckConstraint("discount_amount >= 0", name="ck_lab_subscriptions_discount"),
        sa.CheckConstraint("amount_due >= 0", name="ck_lab_subscriptions_amount_due"),
        sa.ForeignKeyConstraint(["lab_id"], ["labs.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["plan_id"], ["subscription_plans.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["coupon_id"], ["subscription_coupons.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["requested_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["payment_marked_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_lab_subscriptions_status", "lab_subscriptions", ["status"])
    op.create_index("ix_lab_subscriptions_lab_created", "lab_subscriptions", ["lab_id", "created_at"])

    op.create_table(
        "platform_billing_audit",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("actor_id", sa.Uuid(as_uuid=True)),
        sa.Column("action", sa.String(length=48), nullable=False),
        sa.Column("target_type", sa.String(length=32), nullable=False),
        sa.Column("target_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("details", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["actor_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_platform_billing_audit_created", "platform_billing_audit", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_platform_billing_audit_created", table_name="platform_billing_audit")
    op.drop_table("platform_billing_audit")
    op.drop_index("ix_lab_subscriptions_lab_created", table_name="lab_subscriptions")
    op.drop_index("ix_lab_subscriptions_status", table_name="lab_subscriptions")
    op.drop_table("lab_subscriptions")
    op.drop_index("ix_subscription_coupons_is_active", table_name="subscription_coupons")
    op.drop_index("ix_subscription_coupons_code", table_name="subscription_coupons")
    op.drop_table("subscription_coupons")
    op.drop_index("ix_subscription_plans_is_active", table_name="subscription_plans")
    op.drop_index("ix_subscription_plans_code", table_name="subscription_plans")
    op.drop_table("subscription_plans")
