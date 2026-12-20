from datetime import datetime, timezone
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


BillingInterval = Literal["monthly", "yearly"]


class PlanInput(BaseModel):
    code: str = Field(min_length=2, max_length=48, pattern=r"^[a-z0-9][a-z0-9_-]*$")
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=2000)
    monthly_price: Decimal = Field(ge=0, max_digits=10, decimal_places=2)
    yearly_price: Decimal = Field(ge=0, max_digits=10, decimal_places=2)
    features: list[str] = Field(default_factory=list, max_length=20)
    is_active: bool = True


class PlanResponse(PlanInput):
    id: UUID
    model_config = ConfigDict(from_attributes=True)


class CouponInput(BaseModel):
    code: str = Field(min_length=3, max_length=48, pattern=r"^[A-Za-z0-9_-]+$")
    discount_type: Literal["percent", "flat"]
    discount_value: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    plan_id: UUID | None = None
    max_redemptions: int | None = Field(default=None, gt=0)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    is_active: bool = True

    @model_validator(mode="after")
    def validate_coupon(self) -> "CouponInput":
        if self.discount_type == "percent" and self.discount_value > 100:
            raise ValueError("Percentage discounts cannot exceed 100.")
        if self.starts_at and self.ends_at and self.ends_at <= self.starts_at:
            raise ValueError("Coupon expiry must be after its start time.")
        return self


class CouponResponse(CouponInput):
    id: UUID
    redemption_count: int
    model_config = ConfigDict(from_attributes=True)


class CouponQuoteRequest(BaseModel):
    plan_id: UUID
    interval: BillingInterval
    code: str = Field(min_length=3, max_length=48)


class CouponQuoteResponse(BaseModel):
    list_price: Decimal
    discount_amount: Decimal
    amount_due: Decimal
    currency: Literal["INR"] = "INR"


class SubscriptionRequest(BaseModel):
    plan_id: UUID
    interval: BillingInterval
    coupon_code: str | None = Field(default=None, max_length=48)


class SubscriptionAdminUpdate(BaseModel):
    status: Literal["active", "past_due", "cancelled", "expired"]
    payment_status: Literal["pending", "paid", "waived"]
    payment_reference: str | None = Field(default=None, max_length=160)
    period_start: datetime | None = None
    period_end: datetime | None = None

    @model_validator(mode="after")
    def validate_activation(self) -> "SubscriptionAdminUpdate":
        if self.status == "active":
            if self.payment_status not in ("paid", "waived"):
                raise ValueError("An active subscription must be paid or explicitly waived.")
            if not self.period_start or not self.period_end or self.period_end <= self.period_start:
                raise ValueError("Active subscriptions require a valid billing period.")
            period_end = self.period_end
            if period_end.tzinfo is None:
                period_end = period_end.replace(tzinfo=timezone.utc)
            if period_end <= datetime.now(timezone.utc):
                raise ValueError("The subscription billing period must end in the future.")
        return self


class SubscriptionResponse(BaseModel):
    id: UUID
    lab_id: UUID
    lab_name: str | None = None
    plan_id: UUID
    plan_name: str
    status: str
    payment_status: str
    billing_interval: str
    list_price: Decimal
    discount_amount: Decimal
    amount_due: Decimal
    coupon_code: str | None
    payment_reference: str | None
    period_start: datetime | None
    period_end: datetime | None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class SubscriptionAccessResponse(BaseModel):
    access_status: Literal["trialing", "active", "read_only"]
    can_write: bool
    reason: str
    trial_started_at: datetime | None
    trial_ends_at: datetime | None
    trial_days_remaining: int | None
    subscription_status: str | None
    payment_status: str | None
    plan_name: str | None
    period_end: datetime | None
