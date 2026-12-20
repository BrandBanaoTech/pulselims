from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..api.deps import get_current_active_user, verify_lab_access
from ..core.database import get_db
from ..models.lab import Lab
from ..models.subscriptions import (
    LabSubscription,
    PlatformBillingAudit,
    SubscriptionCoupon,
    SubscriptionPlan,
)
from ..models.user import User
from ..schemas.subscriptions import (
    CouponQuoteRequest,
    CouponQuoteResponse,
    PlanResponse,
    SubscriptionAccessResponse,
    SubscriptionRequest,
    SubscriptionResponse,
)
from ..services.subscription_access import get_lab_subscription_access

router = APIRouter(prefix="/billing", tags=["Subscriptions"])
CENT = Decimal("0.01")


def _money(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _utc(value: datetime | None) -> datetime | None:
    if value is not None and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _price(plan: SubscriptionPlan, interval: str) -> Decimal:
    return _money(plan.monthly_price if interval == "monthly" else plan.yearly_price)


def _quote(
    db: Session,
    plan: SubscriptionPlan,
    interval: str,
    code: str | None,
    reserve: bool = False,
) -> tuple[Decimal, Decimal, SubscriptionCoupon | None]:
    list_price = _price(plan, interval)
    if not code:
        return list_price, Decimal("0.00"), None

    coupon_query = select(SubscriptionCoupon).where(
        SubscriptionCoupon.code == code.strip().upper(),
    )
    if reserve:
        coupon_query = coupon_query.with_for_update()
    coupon = db.execute(coupon_query).scalars().first()
    now = datetime.now(timezone.utc)
    if (
        not coupon
        or not coupon.is_active
        or (coupon.plan_id is not None and coupon.plan_id != plan.id)
        or (coupon.max_redemptions is not None and coupon.redemption_count >= coupon.max_redemptions)
        or (_utc(coupon.starts_at) is not None and _utc(coupon.starts_at) > now)
        or (_utc(coupon.ends_at) is not None and _utc(coupon.ends_at) < now)
    ):
        raise HTTPException(status_code=400, detail="This coupon is invalid, expired, or unavailable.")

    if coupon.discount_type == "percent":
        discount = list_price * coupon.discount_value / Decimal("100")
    else:
        discount = coupon.discount_value
    discount = min(_money(discount), list_price)
    return list_price, discount, coupon


def _subscription_response(
    item: LabSubscription,
    plan_name: str,
) -> SubscriptionResponse:
    return SubscriptionResponse(
        id=item.id,
        lab_id=item.lab_id,
        lab_name=None,
        plan_id=item.plan_id,
        plan_name=plan_name,
        status=item.status,
        payment_status=item.payment_status,
        billing_interval=item.billing_interval,
        list_price=item.list_price,
        discount_amount=item.discount_amount,
        amount_due=item.amount_due,
        coupon_code=item.coupon_code,
        payment_reference=item.payment_reference,
        period_start=item.period_start,
        period_end=item.period_end,
        created_at=item.created_at,
    )


def _owner_lab(
    lab: Lab = Depends(verify_lab_access),
    current_user: User = Depends(get_current_active_user),
) -> Lab:
    if lab.owner_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the workspace owner can manage billing.")
    return lab


@router.get("/plans", response_model=list[PlanResponse])
def list_plans(db: Session = Depends(get_db)):
    return db.execute(
        select(SubscriptionPlan)
        .where(SubscriptionPlan.is_active.is_(True))
        .order_by(SubscriptionPlan.monthly_price, SubscriptionPlan.name)
    ).scalars().all()


@router.get("/access", response_model=SubscriptionAccessResponse)
def get_my_subscription_access(
    db: Session = Depends(get_db),
    lab: Lab = Depends(verify_lab_access),
):
    return get_lab_subscription_access(
        db,
        lab.id,
        lab.trial_started_at,
        lab.trial_ends_at,
    )


@router.post("/quote", response_model=CouponQuoteResponse)
def quote_coupon(payload: CouponQuoteRequest, db: Session = Depends(get_db)):
    plan = db.get(SubscriptionPlan, payload.plan_id)
    if not plan or not plan.is_active:
        raise HTTPException(status_code=404, detail="Plan not found.")
    list_price, discount, _ = _quote(db, plan, payload.interval, payload.code)
    return CouponQuoteResponse(
        list_price=list_price,
        discount_amount=discount,
        amount_due=_money(list_price - discount),
    )


@router.get("/subscriptions", response_model=list[SubscriptionResponse])
def list_my_subscriptions(
    db: Session = Depends(get_db),
    lab: Lab = Depends(_owner_lab),
):
    rows = db.execute(
        select(LabSubscription, SubscriptionPlan.name)
        .join(SubscriptionPlan, SubscriptionPlan.id == LabSubscription.plan_id)
        .where(LabSubscription.lab_id == lab.id)
        .order_by(LabSubscription.created_at.desc())
    ).all()
    return [_subscription_response(row, plan_name) for row, plan_name in rows]


@router.post("/subscriptions", response_model=SubscriptionResponse, status_code=status.HTTP_201_CREATED)
def request_subscription(
    payload: SubscriptionRequest,
    db: Session = Depends(get_db),
    lab: Lab = Depends(_owner_lab),
    current_user: User = Depends(get_current_active_user),
):
    plan = db.get(SubscriptionPlan, payload.plan_id)
    if not plan or not plan.is_active:
        raise HTTPException(status_code=404, detail="Plan not found.")

    db.execute(select(Lab.id).where(Lab.id == lab.id).with_for_update())
    existing = db.execute(
        select(LabSubscription).where(
            LabSubscription.lab_id == lab.id,
            LabSubscription.status.in_(("pending_payment", "active", "past_due")),
        )
    ).scalars().first()
    if existing:
        raise HTTPException(status_code=409, detail="This workspace already has a pending or active subscription.")

    list_price, discount, coupon = _quote(
        db, plan, payload.interval, payload.coupon_code, reserve=bool(payload.coupon_code)
    )
    item = LabSubscription(
        id=uuid4(),
        lab_id=lab.id,
        plan_id=plan.id,
        coupon_id=coupon.id if coupon else None,
        requested_by_id=current_user.id,
        status="pending_payment",
        payment_status="pending",
        billing_interval=payload.interval,
        list_price=list_price,
        discount_amount=discount,
        amount_due=_money(list_price - discount),
        coupon_code=coupon.code if coupon else None,
    )
    if coupon:
        coupon.redemption_count += 1
    db.add(item)
    db.add(
        PlatformBillingAudit(
            actor_id=current_user.id,
            action="subscription_requested",
            target_type="subscription",
            target_id=item.id,
            details={"lab_id": str(lab.id), "plan_id": str(plan.id), "amount_due": str(item.amount_due)},
        )
    )
    db.commit()
    db.refresh(item)
    return _subscription_response(item, plan.name)
