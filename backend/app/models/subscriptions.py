import uuid

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    JSON,
    Numeric,
    String,
    Text,
    Uuid,
)
from sqlalchemy.sql import func

from ..core.database import Base


class SubscriptionPlan(Base):
    __tablename__ = "subscription_plans"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    code = Column(String(48), unique=True, nullable=False, index=True)
    name = Column(String(120), nullable=False)
    description = Column(Text, nullable=False, default="")
    monthly_price = Column(Numeric(10, 2), nullable=False)
    yearly_price = Column(Numeric(10, 2), nullable=False)
    features = Column(JSON, nullable=False, default=list)
    is_active = Column(Boolean, nullable=False, default=True, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    __table_args__ = (
        CheckConstraint("monthly_price >= 0", name="ck_subscription_plans_monthly_price"),
        CheckConstraint("yearly_price >= 0", name="ck_subscription_plans_yearly_price"),
    )


class SubscriptionCoupon(Base):
    __tablename__ = "subscription_coupons"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    code = Column(String(48), unique=True, nullable=False, index=True)
    discount_type = Column(String(16), nullable=False)
    discount_value = Column(Numeric(10, 2), nullable=False)
    plan_id = Column(Uuid(as_uuid=True), ForeignKey("subscription_plans.id", ondelete="RESTRICT"))
    max_redemptions = Column(Integer)
    redemption_count = Column(Integer, nullable=False, default=0)
    starts_at = Column(DateTime(timezone=True))
    ends_at = Column(DateTime(timezone=True))
    is_active = Column(Boolean, nullable=False, default=True, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    __table_args__ = (
        CheckConstraint("discount_type IN ('percent', 'flat')", name="ck_subscription_coupons_type"),
        CheckConstraint("discount_value > 0", name="ck_subscription_coupons_value"),
        CheckConstraint(
            "max_redemptions IS NULL OR max_redemptions > 0",
            name="ck_subscription_coupons_max_redemptions",
        ),
        CheckConstraint("redemption_count >= 0", name="ck_subscription_coupons_redemption_count"),
    )


class LabSubscription(Base):
    __tablename__ = "lab_subscriptions"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    lab_id = Column(Uuid(as_uuid=True), ForeignKey("labs.id", ondelete="RESTRICT"), nullable=False)
    plan_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("subscription_plans.id", ondelete="RESTRICT"),
        nullable=False,
    )
    coupon_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("subscription_coupons.id", ondelete="SET NULL"),
    )
    requested_by_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    status = Column(String(24), nullable=False, default="pending_payment", index=True)
    payment_status = Column(String(16), nullable=False, default="pending")
    billing_interval = Column(String(16), nullable=False)
    list_price = Column(Numeric(10, 2), nullable=False)
    discount_amount = Column(Numeric(10, 2), nullable=False, default=0)
    amount_due = Column(Numeric(10, 2), nullable=False)
    coupon_code = Column(String(48))
    payment_reference = Column(String(160))
    period_start = Column(DateTime(timezone=True))
    period_end = Column(DateTime(timezone=True))
    payment_marked_by_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    __table_args__ = (
        CheckConstraint(
            "status IN ('pending_payment', 'active', 'past_due', 'cancelled', 'expired')",
            name="ck_lab_subscriptions_status",
        ),
        CheckConstraint(
            "payment_status IN ('pending', 'paid', 'waived')",
            name="ck_lab_subscriptions_payment_status",
        ),
        CheckConstraint(
            "billing_interval IN ('monthly', 'yearly')",
            name="ck_lab_subscriptions_interval",
        ),
        CheckConstraint("list_price >= 0", name="ck_lab_subscriptions_list_price"),
        CheckConstraint("discount_amount >= 0", name="ck_lab_subscriptions_discount"),
        CheckConstraint("amount_due >= 0", name="ck_lab_subscriptions_amount_due"),
        Index("ix_lab_subscriptions_lab_created", "lab_id", "created_at"),
    )


class PlatformBillingAudit(Base):
    __tablename__ = "platform_billing_audit"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    actor_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    action = Column(String(48), nullable=False)
    target_type = Column(String(32), nullable=False)
    target_id = Column(Uuid(as_uuid=True), nullable=False)
    details = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    __table_args__ = (Index("ix_platform_billing_audit_created", "created_at"),)
