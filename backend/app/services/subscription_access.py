import math
from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models.subscriptions import LabSubscription, SubscriptionPlan
from ..schemas.subscriptions import SubscriptionAccessResponse


def _as_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def get_lab_subscription_access(
    db: Session,
    lab_id: UUID,
    trial_started_at: datetime | None,
    trial_ends_at: datetime | None,
    now: datetime | None = None,
) -> SubscriptionAccessResponse:
    current_time = now or datetime.now(timezone.utc)
    if current_time.tzinfo is None:
        current_time = current_time.replace(tzinfo=timezone.utc)
    else:
        current_time = current_time.astimezone(timezone.utc)
    trial_end = _as_utc(trial_ends_at)
    trial_start = _as_utc(trial_started_at)
    row = db.execute(
        select(LabSubscription, SubscriptionPlan.name)
        .outerjoin(SubscriptionPlan, SubscriptionPlan.id == LabSubscription.plan_id)
        .where(LabSubscription.lab_id == lab_id)
        .order_by(LabSubscription.created_at.desc())
        .limit(1)
    ).first()

    subscription = row[0] if row else None
    plan_name = row[1] if row else None
    period_start = _as_utc(subscription.period_start) if subscription else None
    period_end = _as_utc(subscription.period_end) if subscription else None
    paid_and_current = bool(
        subscription
        and subscription.status == "active"
        and subscription.payment_status in {"paid", "waived"}
        and period_start
        and period_end
        and period_start <= current_time < period_end
    )

    if paid_and_current:
        access_status = "active"
        reason = "paid"
    elif subscription and subscription.status == "past_due":
        access_status = "read_only"
        reason = "payment_past_due"
    elif trial_end and current_time < trial_end:
        access_status = "trialing"
        reason = "trial"
    else:
        access_status = "read_only"
        if subscription and subscription.status == "pending_payment":
            reason = "payment_pending"
        elif subscription and subscription.status == "active":
            reason = "subscription_expired"
        else:
            reason = "trial_expired"

    days_remaining = None
    if access_status == "trialing" and trial_end:
        days_remaining = max(1, math.ceil((trial_end - current_time).total_seconds() / 86400))

    return SubscriptionAccessResponse(
        access_status=access_status,
        can_write=access_status != "read_only",
        reason=reason,
        trial_started_at=trial_start,
        trial_ends_at=trial_end,
        trial_days_remaining=days_remaining,
        subscription_status=subscription.status if subscription else None,
        payment_status=subscription.payment_status if subscription else None,
        plan_name=plan_name,
        period_end=period_end,
    )
