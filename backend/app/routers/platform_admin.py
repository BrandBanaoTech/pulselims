import hashlib
import hmac
import uuid
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Query, Request, status
from pydantic import BaseModel, EmailStr, Field, ValidationError
from sqlalchemy import Date, cast, case, func, literal, or_, select, union_all
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, aliased, selectinload
from sqlalchemy.types import String as SQLString

from ..core.config import settings
from ..core.database import get_db
from ..core.rate_limit import limiter
from ..core.security import create_access_token, decode_access_token, verify_password
from ..models.intake import Intake, SpecimenEvent
from ..models.lab import Lab, LabTest
from ..models.labaccessaudit import LabAccessAuditLog
from ..models.labmembership import LabMembership, MembershipStatus
from ..models.report import LabReport, LabTestParameterOverride, ReportVersionEvent
from ..models.testdictionary import MasterCatalogParameter, MasterCatalogTest
from ..models.subscriptions import (
    LabSubscription,
    PlatformBillingAudit,
    SubscriptionCoupon,
    SubscriptionPlan,
)
from ..models.user import User
from ..schemas.subscriptions import (
    CouponInput,
    CouponResponse,
    PlanInput,
    PlanResponse,
    SubscriptionAdminUpdate,
    SubscriptionResponse,
)
from ..schemas.testdictionary import (
    DepartmentEnum,
    MasterCatalogParameterInput,
    MasterCatalogTestInput,
    MasterCatalogTestResponse,
    SampleTypeEnum,
)
from ..services.email_service import send_admin_login_otp
from ..services.master_catalog import set_master_test_parameters
from ..services.otp_service import create_otp_challenge, verify_otp_challenge

router = APIRouter(prefix="/platform-admin", tags=["Platform Billing Admin"])
LOGIN_PURPOSE = "platform_billing_admin_login"
LOGIN_EXPIRES_MINUTES = 10
ADMIN_TOKEN_MINUTES = 15


class AdminLoginStart(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class AdminLoginVerify(BaseModel):
    email: EmailStr
    otp: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")
    verification_token: str = Field(min_length=1, max_length=256)


class AdminStatusUpdate(BaseModel):
    is_active: bool


class MasterCatalogTestAdminResponse(MasterCatalogTestResponse):
    used_by_labs: int


class MasterCatalogTestPage(BaseModel):
    items: list[MasterCatalogTestAdminResponse]
    total: int
    page: int
    page_size: int


class MasterCatalogImportPayload(BaseModel):
    tests: list[dict[str, Any]] = Field(min_length=1, max_length=1000)


def _login_target(email: str, password_hash: str) -> str:
    fingerprint = hmac.new(
        settings.SECRET_KEY.encode("utf-8"),
        password_hash.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"platform-billing-admin:{email.lower()}:{fingerprint}"


def _require_platform_admin(
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> User:
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(status_code=401, detail="Platform administrator sign-in is required.")
    payload = decode_access_token(token)
    if payload.get("type") != "access" or payload.get("is_superadmin") is not True:
        raise HTTPException(status_code=403, detail="Platform administrator access is required.")
    try:
        user_id = uuid.UUID(payload.get("sub", ""))
    except ValueError:
        raise HTTPException(status_code=401, detail="Invalid administrator session.")
    user = db.get(User, user_id)
    if (
        not user
        or not user.is_active
        or not user.is_platform_admin
        or payload.get("ver") != user.token_version
    ):
        raise HTTPException(status_code=401, detail="Administrator session has been revoked.")
    return user


def _audit(
    db: Session,
    actor: User,
    action: str,
    target_type: str,
    target_id: uuid.UUID,
    details: dict,
) -> None:
    db.add(
        PlatformBillingAudit(
            actor_id=actor.id,
            action=action,
            target_type=target_type,
            target_id=target_id,
            details=details,
        )
    )


def _subscription_response(
    item: LabSubscription,
    plan_name: str,
    lab_name: str,
) -> SubscriptionResponse:
    return SubscriptionResponse(
        id=item.id,
        lab_id=item.lab_id,
        lab_name=lab_name,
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


@router.post("/auth/login/start")
@limiter.limit("5/minute")
def start_login(
    request: Request,
    payload: AdminLoginStart,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    email = str(payload.email).strip().lower()
    user = db.execute(select(User).where(User.email == email)).scalars().first()
    eligible = bool(user and user.is_platform_admin and user.is_active)
    password_hash = user.hashed_password if eligible and user else settings.DUMMY_HASH
    password_valid = verify_password(payload.password, password_hash)
    if not eligible or not password_valid or not user:
        raise HTTPException(status_code=401, detail="Invalid administrator credentials.")

    otp, verification_token = create_otp_challenge(
        db,
        _login_target(email, user.hashed_password),
        purpose=LOGIN_PURPOSE,
        expires_in_minutes=LOGIN_EXPIRES_MINUTES,
    )
    _audit(db, user, "platform_admin_login_otp_sent", "user", user.id, {})
    db.commit()
    background_tasks.add_task(send_admin_login_otp, user.email, otp, LOGIN_EXPIRES_MINUTES)
    return {
        "verification_token": verification_token,
        "expires_in_minutes": LOGIN_EXPIRES_MINUTES,
        "message": "A verification code has been sent to the administrator email.",
    }


@router.post("/auth/login/verify")
@limiter.limit("5/minute")
def verify_login(
    request: Request,
    payload: AdminLoginVerify,
    db: Session = Depends(get_db),
):
    email = str(payload.email).strip().lower()
    user = db.execute(select(User).where(User.email == email)).scalars().first()
    if (
        not user
        or not user.is_platform_admin
        or not user.is_active
        or not verify_otp_challenge(
            db,
            _login_target(email, user.hashed_password),
            payload.otp,
            payload.verification_token,
            purpose=LOGIN_PURPOSE,
        )
    ):
        raise HTTPException(status_code=401, detail="The verification code is invalid or expired.")

    token = create_access_token(
        subject=user.id,
        email=user.email,
        mobile=user.mobile or "",
        is_superadmin=True,
        token_version=user.token_version,
        expires_delta=timedelta(minutes=ADMIN_TOKEN_MINUTES),
    )
    _audit(db, user, "platform_admin_signed_in", "user", user.id, {})
    db.commit()
    return {"access_token": token, "token_type": "bearer", "expires_in_seconds": ADMIN_TOKEN_MINUTES * 60}


def _activity_union():
    billing_actor = aliased(User)
    access_actor = aliased(User)
    report_actor = aliased(User)

    empty_status = literal(None, type_=SQLString)
    return union_all(
        select(
            literal("platform_admin").label("source"),
            cast(PlatformBillingAudit.id, SQLString).label("id"),
            PlatformBillingAudit.action.label("action"),
            PlatformBillingAudit.target_type.label("target_type"),
            cast(PlatformBillingAudit.target_id, SQLString).label("target_id"),
            PlatformBillingAudit.created_at.label("created_at"),
            billing_actor.full_name.label("actor_name"),
            literal(None, type_=SQLString).label("lab_name"),
            empty_status.label("from_status"),
            empty_status.label("to_status"),
        ).outerjoin(billing_actor, billing_actor.id == PlatformBillingAudit.actor_id),
        select(
            literal("lab_access").label("source"),
            cast(LabAccessAuditLog.id, SQLString).label("id"),
            LabAccessAuditLog.action.label("action"),
            literal("user", type_=SQLString).label("target_type"),
            cast(LabAccessAuditLog.target_user_id, SQLString).label("target_id"),
            LabAccessAuditLog.created_at.label("created_at"),
            access_actor.full_name.label("actor_name"),
            Lab.name.label("lab_name"),
            empty_status.label("from_status"),
            empty_status.label("to_status"),
        )
        .join(Lab, Lab.id == LabAccessAuditLog.lab_id)
        .outerjoin(access_actor, access_actor.id == LabAccessAuditLog.actor_user_id),
        select(
            literal("report").label("source"),
            cast(ReportVersionEvent.id, SQLString).label("id"),
            ReportVersionEvent.action.label("action"),
            literal("report", type_=SQLString).label("target_type"),
            cast(ReportVersionEvent.report_id, SQLString).label("target_id"),
            ReportVersionEvent.created_at.label("created_at"),
            func.coalesce(report_actor.full_name, ReportVersionEvent.actor_name).label("actor_name"),
            Lab.name.label("lab_name"),
            empty_status.label("from_status"),
            empty_status.label("to_status"),
        )
        .join(LabReport, LabReport.id == ReportVersionEvent.report_id)
        .join(Lab, Lab.id == LabReport.lab_id)
        .outerjoin(report_actor, report_actor.id == ReportVersionEvent.actor_id),
        select(
            literal("specimen").label("source"),
            cast(SpecimenEvent.id, SQLString).label("id"),
            SpecimenEvent.action.label("action"),
            literal("intake", type_=SQLString).label("target_type"),
            cast(SpecimenEvent.intake_id, SQLString).label("target_id"),
            SpecimenEvent.created_at.label("created_at"),
            SpecimenEvent.actor_name.label("actor_name"),
            Lab.name.label("lab_name"),
            SpecimenEvent.from_status.label("from_status"),
            SpecimenEvent.to_status.label("to_status"),
        ).join(Lab, Lab.id == SpecimenEvent.lab_id),
    )


def _activity_page(db: Session, page: int, page_size: int, search: str | None = None):
    activity = _activity_union().subquery()
    query = select(activity)
    if search:
        pattern = f"%{search.strip()}%"
        query = query.where(
            or_(
                activity.c.source.ilike(pattern),
                activity.c.action.ilike(pattern),
                activity.c.target_type.ilike(pattern),
                activity.c.target_id.ilike(pattern),
                activity.c.actor_name.ilike(pattern),
                activity.c.lab_name.ilike(pattern),
            )
        )

    total = db.execute(
        select(func.count()).select_from(query.order_by(None).subquery())
    ).scalar_one()
    rows = db.execute(
        query.order_by(activity.c.created_at.desc(), activity.c.source, activity.c.id)
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).mappings().all()
    return {
        "items": [dict(row) for row in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.get("/overview")
def admin_overview(
    db: Session = Depends(get_db),
    _admin: User = Depends(_require_platform_admin),
):
    users_total = db.execute(select(func.count(User.id))).scalar_one()
    users_active = db.execute(
        select(func.count(User.id)).where(User.is_active.is_(True))
    ).scalar_one()
    labs_total = db.execute(select(func.count(Lab.id))).scalar_one()
    labs_active = db.execute(
        select(func.count(Lab.id)).where(Lab.is_active.is_(True))
    ).scalar_one()
    reports_total = db.execute(
        select(func.count(LabReport.id))
        .join(Intake, Intake.id == LabReport.intake_id)
        .where(Intake.is_deleted.is_(False))
    ).scalar_one()
    reports_pending = db.execute(
        select(func.count(LabReport.id))
        .join(Intake, Intake.id == LabReport.intake_id)
        .where(
            Intake.is_deleted.is_(False),
            LabReport.status.in_(("draft", "reviewed", "approved")),
        )
    ).scalar_one()
    subscriptions_pending = db.execute(
        select(func.count(LabSubscription.id)).where(
            LabSubscription.status == "pending_payment"
        )
    ).scalar_one()

    return {
        "current_admin_id": str(_admin.id),
        "users_total": users_total,
        "users_active": users_active,
        "labs_total": labs_total,
        "labs_active": labs_active,
        "reports_total": reports_total,
        "reports_pending": reports_pending,
        "subscriptions_pending": subscriptions_pending,
        "recent_activity": _activity_page(db, 1, 8)["items"],
    }


def _analytics_day_expression(db: Session, column):
    if db.get_bind().dialect.name == "sqlite":
        return func.date(column)
    return cast(column, Date)


def _date_key(value) -> str:
    return value.isoformat() if isinstance(value, date) else str(value)[:10]


def _add_daily_counts(db: Session, target: dict, statement, metric: str) -> None:
    for day, count in db.execute(statement).all():
        target.setdefault(_date_key(day), {})[metric] = int(count or 0)


@router.get("/analytics")
def admin_analytics(
    period_days: int = Query(default=30, ge=30, le=365),
    db: Session = Depends(get_db),
    _admin: User = Depends(_require_platform_admin),
):
    if period_days not in (30, 90, 365):
        raise HTTPException(status_code=422, detail="Choose a 30, 90, or 365 day analytics period.")

    today = datetime.now(timezone.utc).date()
    first_day = today - timedelta(days=period_days - 1)
    start = datetime.combine(first_day, time.min, tzinfo=timezone.utc)
    daily: dict[str, dict] = {}

    user_day = _analytics_day_expression(db, User.created_at)
    lab_day = _analytics_day_expression(db, Lab.created_at)
    report_day = _analytics_day_expression(db, LabReport.created_at)
    subscription_day = _analytics_day_expression(db, LabSubscription.created_at)
    payment_day = _analytics_day_expression(db, PlatformBillingAudit.created_at)

    _add_daily_counts(
        db, daily,
        select(user_day, func.count(User.id))
        .where(User.created_at >= start)
        .group_by(user_day),
        "users",
    )
    _add_daily_counts(
        db, daily,
        select(lab_day, func.count(Lab.id))
        .where(Lab.created_at >= start)
        .group_by(lab_day),
        "labs",
    )
    _add_daily_counts(
        db, daily,
        select(report_day, func.count(LabReport.id))
        .join(Intake, Intake.id == LabReport.intake_id)
        .where(LabReport.created_at >= start, Intake.is_deleted.is_(False))
        .group_by(report_day),
        "reports",
    )
    _add_daily_counts(
        db, daily,
        select(subscription_day, func.count(LabSubscription.id))
        .where(LabSubscription.created_at >= start)
        .group_by(subscription_day),
        "subscriptions",
    )

    before_payment_status = PlatformBillingAudit.details["before"]["payment_status"].as_string()
    after_payment_status = PlatformBillingAudit.details["after"]["payment_status"].as_string()
    paid_events = (
        select(
            payment_day,
            func.count(LabSubscription.id),
            func.coalesce(func.sum(LabSubscription.amount_due), 0),
        )
        .join(LabSubscription, LabSubscription.id == PlatformBillingAudit.target_id)
        .where(
            PlatformBillingAudit.created_at >= start,
            PlatformBillingAudit.action == "subscription_updated",
            PlatformBillingAudit.target_type == "subscription",
            before_payment_status != "paid",
            after_payment_status == "paid",
        )
        .group_by(payment_day)
    )
    for day, payment_count, revenue in db.execute(paid_events).all():
        row = daily.setdefault(_date_key(day), {})
        row["paid_payments"] = int(payment_count or 0)
        row["revenue_collected"] = float(revenue or 0)

    users_total = db.execute(select(func.count(User.id))).scalar_one()
    users_active = db.execute(
        select(func.count(User.id)).where(User.is_active.is_(True))
    ).scalar_one()
    labs_total = db.execute(select(func.count(Lab.id))).scalar_one()
    labs_active = db.execute(
        select(func.count(Lab.id)).where(Lab.is_active.is_(True))
    ).scalar_one()
    report_versions = db.execute(
        select(func.count(LabReport.id))
        .join(Intake, Intake.id == LabReport.intake_id)
        .where(
            LabReport.created_at >= start,
            Intake.is_deleted.is_(False),
        )
    ).scalar_one()

    pending_subscriptions, pending_revenue = db.execute(
        select(
            func.count(LabSubscription.id),
            func.coalesce(func.sum(LabSubscription.amount_due), 0),
        ).where(
            LabSubscription.status == "pending_payment",
            LabSubscription.payment_status == "pending",
        )
    ).one()
    active_paid_subscriptions = db.execute(
        select(
            func.count(LabSubscription.id),
            func.coalesce(
                func.sum(
                    case(
                        (
                            LabSubscription.billing_interval == "yearly",
                            LabSubscription.amount_due / 12,
                        ),
                        else_=LabSubscription.amount_due,
                    )
                ),
                0,
            ),
        ).where(
            LabSubscription.status == "active",
            LabSubscription.payment_status == "paid",
        )
    ).one()
    revenue_collected = sum(
        (Decimal(str(values.get("revenue_collected", 0))) for values in daily.values()),
        Decimal("0"),
    )
    paid_payment_count = sum(values.get("paid_payments", 0) for values in daily.values())

    if period_days == 365:
        buckets: dict[str, dict] = {}
        for day_key, values in daily.items():
            bucket_key = day_key[:7]
            row = buckets.setdefault(bucket_key, {})
            for metric in ("users", "labs", "reports", "subscriptions", "paid_payments", "revenue_collected"):
                row[metric] = row.get(metric, 0) + values.get(metric, 0)
        month = first_day.replace(day=1)
        series = []
        while month <= today:
            bucket_key = month.strftime("%Y-%m")
            values = buckets.get(bucket_key, {})
            series.append({
                "date": f"{bucket_key}-01",
                "label": month.strftime("%b %Y"),
                **{
                    metric: values.get(metric, 0)
                    for metric in ("users", "labs", "reports", "subscriptions", "paid_payments", "revenue_collected")
                },
            })
            month = month.replace(
                year=month.year + (1 if month.month == 12 else 0),
                month=1 if month.month == 12 else month.month + 1,
            )
    else:
        series = []
        for offset in range(period_days):
            bucket_date = first_day + timedelta(days=offset)
            values = daily.get(bucket_date.isoformat(), {})
            series.append({
                "date": bucket_date.isoformat(),
                "label": f"{bucket_date.strftime('%b')} {bucket_date.day}",
                **{
                    metric: values.get(metric, 0)
                    for metric in ("users", "labs", "reports", "subscriptions", "paid_payments", "revenue_collected")
                },
            })

    return {
        "period_days": period_days,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "summary": {
            "users_total": users_total,
            "users_active": users_active,
            "new_users": sum(values.get("users", 0) for values in daily.values()),
            "labs_total": labs_total,
            "labs_active": labs_active,
            "new_labs": sum(values.get("labs", 0) for values in daily.values()),
            "report_versions": report_versions,
            "new_subscriptions": sum(values.get("subscriptions", 0) for values in daily.values()),
            "paid_subscription_payments": paid_payment_count,
            "revenue_collected": float(revenue_collected),
            "pending_subscriptions": int(pending_subscriptions or 0),
            "pending_revenue": float(pending_revenue or 0),
            "active_paid_subscriptions": int(active_paid_subscriptions[0] or 0),
            "estimated_monthly_recurring_revenue": float(active_paid_subscriptions[1] or 0),
        },
        "series": series,
    }


def _master_catalog_import_preview(db: Session, rows: list[dict[str, Any]]):
    normalized_codes = {
        code
        for row in rows
        if isinstance(row, dict)
        for code in [str(row.get("loinc_code", "")).strip()]
        if code
    }
    existing_tests = db.execute(
        select(MasterCatalogTest)
        .options(selectinload(MasterCatalogTest.parameters))
        .where(MasterCatalogTest.loinc_code.in_(normalized_codes))
    ).scalars().all() if normalized_codes else []
    existing_by_code = {test.loinc_code: test for test in existing_tests}
    seen_codes: set[str] = set()
    parsed: list[tuple[MasterCatalogTestInput, MasterCatalogTest | None]] = []
    preview_rows = []

    for index, row in enumerate(rows, start=1):
        try:
            test_data = MasterCatalogTestInput.model_validate(row)
        except ValidationError as error:
            preview_rows.append({
                "row": index,
                "name": row.get("official_name", f"Row {index}") if isinstance(row, dict) else f"Row {index}",
                "action": "invalid",
                "errors": [
                    f"{'.'.join(str(part) for part in issue['loc'])}: {issue['msg']}"
                    for issue in error.errors()
                ],
            })
            continue

        code = test_data.loinc_code
        if code and code in seen_codes:
            preview_rows.append({
                "row": index,
                "name": test_data.official_name,
                "loinc_code": code,
                "action": "invalid",
                "errors": [f"LOINC code '{code}' appears more than once in this file."],
            })
            continue
        if code:
            seen_codes.add(code)
        existing = existing_by_code.get(code) if code else None
        if existing:
            removed_parameters = _catalog_parameters_removed(existing, test_data)
            if removed_parameters:
                override_count = db.execute(
                    select(func.count(LabTestParameterOverride.id)).where(
                        LabTestParameterOverride.master_parameter_id.in_(
                            [parameter.id for parameter in removed_parameters]
                        )
                    )
                ).scalar_one()
                if override_count:
                    preview_rows.append({
                        "row": index,
                        "name": test_data.official_name,
                        "loinc_code": code,
                        "action": "invalid",
                        "errors": [
                            "Parameters used by laboratory overrides cannot be removed: "
                            + ", ".join(parameter.name for parameter in removed_parameters)
                            + "."
                        ],
                    })
                    continue
        parsed.append((test_data, existing))
        preview_rows.append({
            "row": index,
            "name": test_data.official_name,
            "loinc_code": code,
            "action": "update" if existing else "add",
            "errors": [],
        })

    return parsed, {
        "total": len(rows),
        "add": sum(1 for row in preview_rows if row["action"] == "add"),
        "update": sum(1 for row in preview_rows if row["action"] == "update"),
        "invalid": sum(1 for row in preview_rows if row["action"] == "invalid"),
        "items": preview_rows,
    }


def _master_test_usage_count(db: Session, test_id: uuid.UUID) -> int:
    parameterized_lab_tests = (
        select(LabTestParameterOverride.lab_test_id)
        .join(
            MasterCatalogParameter,
            MasterCatalogParameter.id == LabTestParameterOverride.master_parameter_id,
        )
        .where(MasterCatalogParameter.master_test_id == test_id)
    )
    return db.execute(
        select(func.count(func.distinct(LabTest.lab_id))).where(
            or_(
                LabTest.master_test_id == test_id,
                LabTest.id.in_(parameterized_lab_tests),
            )
        )
    ).scalar_one()


def _catalog_parameters_removed(
    test: MasterCatalogTest,
    payload: MasterCatalogTestInput,
) -> list[MasterCatalogParameter]:
    if "parameters" not in payload.model_fields_set and "pdf_result_fields" not in payload.model_fields_set:
        return []
    if payload.parameters is None:
        desired_names = [name.strip() for name in payload.pdf_result_fields if name.strip()]
    else:
        desired_names = [parameter.name for parameter in payload.parameters]
    existing = list(test.parameters)
    existing_by_name = {parameter.name.casefold(): parameter for parameter in existing}
    assigned: set[int] = set()
    for index, name in enumerate(desired_names):
        parameter = existing_by_name.get(name.casefold())
        if parameter is None and index < len(existing) and id(existing[index]) not in assigned:
            parameter = existing[index]
        if parameter is not None:
            assigned.add(id(parameter))
    return [parameter for parameter in existing if id(parameter) not in assigned]


def _reject_removal_of_overridden_parameters(
    db: Session,
    test: MasterCatalogTest,
    payload: MasterCatalogTestInput,
) -> None:
    removed = _catalog_parameters_removed(test, payload)
    if not removed:
        return
    override_count = db.execute(
        select(func.count(LabTestParameterOverride.id)).where(
            LabTestParameterOverride.master_parameter_id.in_([parameter.id for parameter in removed])
        )
    ).scalar_one()
    if override_count:
        names = ", ".join(parameter.name for parameter in removed)
        raise HTTPException(
            status_code=409,
            detail=f"Parameters in use by laboratory overrides cannot be removed: {names}.",
        )


def _apply_master_catalog_input(
    test: MasterCatalogTest,
    payload: MasterCatalogTestInput,
    *,
    updating: bool,
) -> None:
    for key, value in payload.model_dump(
        exclude={"parameters", "pdf_result_fields"}
    ).items():
        setattr(test, key, value)
    if not updating or "parameters" in payload.model_fields_set or "pdf_result_fields" in payload.model_fields_set:
        set_master_test_parameters(
            test,
            payload.parameters,
            payload.pdf_result_fields,
        )


@router.get("/master-tests", response_model=MasterCatalogTestPage)
def admin_list_master_tests(
    q: str | None = Query(default=None, max_length=120),
    department: DepartmentEnum | None = None,
    sample_type: SampleTypeEnum | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    db: Session = Depends(get_db),
    _admin: User = Depends(_require_platform_admin),
):
    filters = []
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        filters.append(
            or_(
                MasterCatalogTest.official_name.ilike(pattern),
                MasterCatalogTest.loinc_code.ilike(pattern),
            )
        )
    if department:
        filters.append(MasterCatalogTest.department == department)
    if sample_type:
        filters.append(MasterCatalogTest.sample_type == sample_type)

    total = db.execute(
        select(func.count(MasterCatalogTest.id)).where(*filters)
    ).scalar_one()
    used_by_labs = (
        select(func.count(func.distinct(LabTest.lab_id)))
        .where(
            or_(
                LabTest.master_test_id == MasterCatalogTest.id,
                LabTest.id.in_(
                    select(LabTestParameterOverride.lab_test_id)
                    .join(
                        MasterCatalogParameter,
                        MasterCatalogParameter.id == LabTestParameterOverride.master_parameter_id,
                    )
                    .where(MasterCatalogParameter.master_test_id == MasterCatalogTest.id)
                ),
            )
        )
        .correlate(MasterCatalogTest)
        .scalar_subquery()
    )
    rows = db.execute(
        select(MasterCatalogTest, used_by_labs.label("used_by_labs"))
        .options(selectinload(MasterCatalogTest.parameters))
        .where(*filters)
        .order_by(MasterCatalogTest.official_name, MasterCatalogTest.id)
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    items = [
        MasterCatalogTestAdminResponse.model_validate({
            **MasterCatalogTestResponse.model_validate(test).model_dump(),
            "used_by_labs": used_count,
        })
        for test, used_count in rows
    ]
    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.post(
    "/master-tests",
    response_model=MasterCatalogTestAdminResponse,
    status_code=status.HTTP_201_CREATED,
)
def admin_create_master_test(
    payload: MasterCatalogTestInput,
    db: Session = Depends(get_db),
    admin: User = Depends(_require_platform_admin),
):
    if payload.loinc_code and db.execute(
        select(MasterCatalogTest.id).where(MasterCatalogTest.loinc_code == payload.loinc_code)
    ).first():
        raise HTTPException(status_code=409, detail="A master test already uses this LOINC code.")

    test = MasterCatalogTest()
    _apply_master_catalog_input(test, payload, updating=False)
    db.add(test)
    try:
        db.flush()
        _audit(
            db, admin, "master_test_created", "master_test", test.id,
            {"official_name": test.official_name, "loinc_code": test.loinc_code},
        )
        db.commit()
        db.refresh(test)
        linked_lab_count = _master_test_usage_count(db, test.id)
        return MasterCatalogTestAdminResponse.model_validate({
            **MasterCatalogTestResponse.model_validate(test).model_dump(),
            "used_by_labs": linked_lab_count,
        })
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="The master test conflicts with an existing catalog record.") from error


@router.put("/master-tests/{test_id}", response_model=MasterCatalogTestAdminResponse)
def admin_update_master_test(
    test_id: uuid.UUID,
    payload: MasterCatalogTestInput,
    db: Session = Depends(get_db),
    admin: User = Depends(_require_platform_admin),
):
    test = db.execute(
        select(MasterCatalogTest)
        .options(selectinload(MasterCatalogTest.parameters))
        .where(MasterCatalogTest.id == test_id)
    ).scalars().first()
    if not test:
        raise HTTPException(status_code=404, detail="Master test not found.")
    if payload.loinc_code and db.execute(
        select(MasterCatalogTest.id).where(
            MasterCatalogTest.loinc_code == payload.loinc_code,
            MasterCatalogTest.id != test.id,
        )
    ).first():
        raise HTTPException(status_code=409, detail="A master test already uses this LOINC code.")

    before = {"official_name": test.official_name, "loinc_code": test.loinc_code}
    _reject_removal_of_overridden_parameters(db, test, payload)
    _apply_master_catalog_input(test, payload, updating=True)
    try:
        _audit(
            db, admin, "master_test_updated", "master_test", test.id,
            {
                "before": before,
                "after": {"official_name": test.official_name, "loinc_code": test.loinc_code},
            },
        )
        db.commit()
        db.refresh(test)
        linked_lab_count = _master_test_usage_count(db, test.id)
        return MasterCatalogTestAdminResponse.model_validate({
            **MasterCatalogTestResponse.model_validate(test).model_dump(),
            "used_by_labs": linked_lab_count,
        })
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="The master test conflicts with an existing catalog record.") from error


@router.delete("/master-tests/{test_id}", status_code=status.HTTP_204_NO_CONTENT)
def admin_delete_master_test(
    test_id: uuid.UUID,
    db: Session = Depends(get_db),
    admin: User = Depends(_require_platform_admin),
):
    test = db.get(MasterCatalogTest, test_id)
    if not test:
        raise HTTPException(status_code=404, detail="Master test not found.")
    linked_lab_count = _master_test_usage_count(db, test.id)
    if linked_lab_count:
        raise HTTPException(
            status_code=409,
            detail=f"This master test is used by {linked_lab_count} laboratory workspace(s) and cannot be deleted.",
        )
    _audit(
        db, admin, "master_test_deleted", "master_test", test.id,
        {"official_name": test.official_name, "loinc_code": test.loinc_code},
    )
    db.delete(test)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="This master test is still linked to laboratory records and cannot be deleted.",
        ) from error
    return None


@router.post("/master-tests/import/preview")
def admin_preview_master_test_import(
    payload: MasterCatalogImportPayload,
    db: Session = Depends(get_db),
    _admin: User = Depends(_require_platform_admin),
):
    _, preview = _master_catalog_import_preview(db, payload.tests)
    return preview


@router.post("/master-tests/import")
def admin_import_master_tests(
    payload: MasterCatalogImportPayload,
    db: Session = Depends(get_db),
    admin: User = Depends(_require_platform_admin),
):
    parsed, preview = _master_catalog_import_preview(db, payload.tests)
    if preview["invalid"]:
        raise HTTPException(
            status_code=422,
            detail={"message": "Fix invalid rows before importing.", "preview": preview},
        )

    added = 0
    updated = 0
    try:
        for test_data, existing in parsed:
            if existing:
                target = existing
                _apply_master_catalog_input(target, test_data, updating=True)
                updated += 1
            else:
                target = MasterCatalogTest()
                _apply_master_catalog_input(target, test_data, updating=False)
                db.add(target)
                db.flush()
                added += 1
            _audit(
                db, admin, "master_test_imported", "master_test", target.id,
                {
                    "official_name": test_data.official_name,
                    "loinc_code": test_data.loinc_code,
                },
            )
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="The catalog changed after preview; refresh and review the import again.",
        ) from error
    return {"added": added, "updated": updated}


@router.get("/users")
def admin_list_users(
    q: str | None = Query(default=None, max_length=120),
    is_active: bool | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    db: Session = Depends(get_db),
    _admin: User = Depends(_require_platform_admin),
):
    query = select(
        User.id.label("id"),
        User.full_name.label("full_name"),
        User.email.label("email"),
        User.is_active.label("is_active"),
        User.is_verified.label("is_verified"),
        User.is_platform_admin.label("is_platform_admin"),
        User.created_at.label("created_at"),
    )
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        query = query.where(
            or_(User.full_name.ilike(pattern), User.email.ilike(pattern))
        )
    if is_active is not None:
        query = query.where(User.is_active.is_(is_active))

    total = db.execute(
        select(func.count()).select_from(query.order_by(None).subquery())
    ).scalar_one()
    rows = db.execute(
        query.order_by(User.created_at.desc(), User.id)
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).mappings().all()
    return {
        "items": [dict(row) for row in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.patch("/users/{user_id}/status")
def set_user_status(
    user_id: uuid.UUID,
    payload: AdminStatusUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(_require_platform_admin),
):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    if user.is_active == payload.is_active:
        return {"id": user.id, "is_active": user.is_active}
    if user.id == admin.id and not payload.is_active:
        raise HTTPException(status_code=409, detail="You cannot suspend your own administrator account.")
    if user.is_platform_admin and not payload.is_active:
        active_admins = db.execute(
            select(func.count(User.id)).where(
                User.is_platform_admin.is_(True),
                User.is_active.is_(True),
            )
        ).scalar_one()
        if active_admins <= 1:
            raise HTTPException(
                status_code=409,
                detail="The last active platform administrator cannot be suspended.",
            )

    previous_status = user.is_active
    user.is_active = payload.is_active
    user.token_version += 1
    _audit(
        db,
        admin,
        "user_status_updated",
        "user",
        user.id,
        {"before": {"is_active": previous_status}, "after": {"is_active": user.is_active}},
    )
    db.commit()
    return {"id": user.id, "is_active": user.is_active}


@router.get("/labs")
def admin_list_labs(
    q: str | None = Query(default=None, max_length=120),
    is_active: bool | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    db: Session = Depends(get_db),
    _admin: User = Depends(_require_platform_admin),
):
    owner = aliased(User)
    active_members = (
        select(func.count(LabMembership.id))
        .where(
            LabMembership.lab_id == Lab.id,
            LabMembership.status == MembershipStatus.ACTIVE,
        )
        .correlate(Lab)
        .scalar_subquery()
    )
    intake_count = (
        select(func.count(Intake.id))
        .where(Intake.lab_id == Lab.id, Intake.is_deleted.is_(False))
        .correlate(Lab)
        .scalar_subquery()
    )
    query = select(
        Lab.id.label("id"),
        Lab.name.label("name"),
        Lab.license_number.label("license_number"),
        Lab.support_email.label("support_email"),
        Lab.is_active.label("is_active"),
        Lab.created_at.label("created_at"),
        owner.full_name.label("owner_name"),
        owner.email.label("owner_email"),
        active_members.label("active_members"),
        intake_count.label("intake_count"),
    ).join(owner, owner.id == Lab.owner_id)
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        query = query.where(
            or_(
                Lab.name.ilike(pattern),
                Lab.license_number.ilike(pattern),
                Lab.support_email.ilike(pattern),
                owner.full_name.ilike(pattern),
                owner.email.ilike(pattern),
            )
        )
    if is_active is not None:
        query = query.where(Lab.is_active.is_(is_active))

    total = db.execute(
        select(func.count()).select_from(query.order_by(None).subquery())
    ).scalar_one()
    rows = db.execute(
        query.order_by(Lab.created_at.desc(), Lab.id)
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).mappings().all()
    return {
        "items": [dict(row) for row in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.patch("/labs/{lab_id}/status")
def set_lab_status(
    lab_id: uuid.UUID,
    payload: AdminStatusUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(_require_platform_admin),
):
    lab = db.get(Lab, lab_id)
    if not lab:
        raise HTTPException(status_code=404, detail="Laboratory not found.")
    if lab.is_active == payload.is_active:
        return {"id": lab.id, "is_active": lab.is_active}

    previous_status = lab.is_active
    lab.is_active = payload.is_active
    _audit(
        db,
        admin,
        "lab_status_updated",
        "lab",
        lab.id,
        {"before": {"is_active": previous_status}, "after": {"is_active": lab.is_active}},
    )
    db.commit()
    return {"id": lab.id, "is_active": lab.is_active}


@router.get("/reports")
def admin_list_reports(
    q: str | None = Query(default=None, max_length=120),
    report_status: str | None = Query(
        default=None,
        pattern=r"^(draft|reviewed|approved|released)$",
    ),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    db: Session = Depends(get_db),
    _admin: User = Depends(_require_platform_admin),
):
    updater = aliased(User)
    query = (
        select(
            LabReport.id.label("id"),
            LabReport.lab_id.label("lab_id"),
            Lab.name.label("lab_name"),
            LabReport.version_number.label("version_number"),
            LabReport.status.label("status"),
            LabReport.amended_from_id.is_not(None).label("is_amended"),
            LabReport.created_at.label("created_at"),
            LabReport.updated_at.label("updated_at"),
            LabReport.released_at.label("released_at"),
            updater.full_name.label("updated_by"),
        )
        .join(Lab, Lab.id == LabReport.lab_id)
        .join(Intake, Intake.id == LabReport.intake_id)
        .outerjoin(updater, updater.id == LabReport.updated_by_id)
        .where(Intake.is_deleted.is_(False))
    )
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        query = query.where(
            or_(
                cast(LabReport.id, SQLString).ilike(pattern),
                Lab.name.ilike(pattern),
                cast(Lab.id, SQLString).ilike(pattern),
            )
        )
    if report_status:
        query = query.where(LabReport.status == report_status)

    total = db.execute(
        select(func.count()).select_from(query.order_by(None).subquery())
    ).scalar_one()
    rows = db.execute(
        query.order_by(LabReport.updated_at.desc(), LabReport.created_at.desc(), LabReport.id)
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).mappings().all()
    return {
        "items": [dict(row) for row in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.get("/activity")
def admin_activity(
    q: str | None = Query(default=None, max_length=120),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db),
    _admin: User = Depends(_require_platform_admin),
):
    return _activity_page(db, page, page_size, q)


@router.get("/plans", response_model=list[PlanResponse])
def admin_list_plans(
    db: Session = Depends(get_db),
    _admin: User = Depends(_require_platform_admin),
):
    return db.execute(select(SubscriptionPlan).order_by(SubscriptionPlan.created_at.desc())).scalars().all()


@router.post("/plans", response_model=PlanResponse, status_code=status.HTTP_201_CREATED)
def create_plan(
    payload: PlanInput,
    db: Session = Depends(get_db),
    admin: User = Depends(_require_platform_admin),
):
    if db.execute(select(SubscriptionPlan.id).where(SubscriptionPlan.code == payload.code)).first():
        raise HTTPException(status_code=409, detail="A plan with this code already exists.")
    plan = SubscriptionPlan(**payload.model_dump())
    db.add(plan)
    try:
        db.flush()
        _audit(db, admin, "plan_created", "plan", plan.id, {"code": plan.code})
        db.commit()
        db.refresh(plan)
        return plan
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="A plan with this code already exists.") from error


@router.put("/plans/{plan_id}", response_model=PlanResponse)
def update_plan(
    plan_id: uuid.UUID,
    payload: PlanInput,
    db: Session = Depends(get_db),
    admin: User = Depends(_require_platform_admin),
):
    plan = db.get(SubscriptionPlan, plan_id)
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found.")
    duplicate = db.execute(
        select(SubscriptionPlan.id).where(
            SubscriptionPlan.code == payload.code,
            SubscriptionPlan.id != plan.id,
        )
    ).first()
    if duplicate:
        raise HTTPException(status_code=409, detail="A plan with this code already exists.")
    before = {"code": plan.code, "monthly_price": str(plan.monthly_price), "yearly_price": str(plan.yearly_price)}
    for key, value in payload.model_dump().items():
        setattr(plan, key, value)
    _audit(
        db,
        admin,
        "plan_updated",
        "plan",
        plan.id,
        {"before": before, "after": {"code": plan.code, "monthly_price": str(plan.monthly_price), "yearly_price": str(plan.yearly_price)}},
    )
    db.commit()
    db.refresh(plan)
    return plan


@router.get("/coupons", response_model=list[CouponResponse])
def admin_list_coupons(
    db: Session = Depends(get_db),
    _admin: User = Depends(_require_platform_admin),
):
    return db.execute(select(SubscriptionCoupon).order_by(SubscriptionCoupon.created_at.desc())).scalars().all()


@router.post("/coupons", response_model=CouponResponse, status_code=status.HTTP_201_CREATED)
def create_coupon(
    payload: CouponInput,
    db: Session = Depends(get_db),
    admin: User = Depends(_require_platform_admin),
):
    code = payload.code.upper()
    if db.execute(select(SubscriptionCoupon.id).where(SubscriptionCoupon.code == code)).first():
        raise HTTPException(status_code=409, detail="A coupon with this code already exists.")
    if payload.plan_id and not db.get(SubscriptionPlan, payload.plan_id):
        raise HTTPException(status_code=404, detail="Coupon plan not found.")
    coupon = SubscriptionCoupon(
        **payload.model_dump(exclude={"code"}),
        code=code,
    )
    db.add(coupon)
    db.flush()
    _audit(db, admin, "coupon_created", "coupon", coupon.id, {"code": code})
    db.commit()
    db.refresh(coupon)
    return coupon


@router.put("/coupons/{coupon_id}", response_model=CouponResponse)
def update_coupon(
    coupon_id: uuid.UUID,
    payload: CouponInput,
    db: Session = Depends(get_db),
    admin: User = Depends(_require_platform_admin),
):
    coupon = db.get(SubscriptionCoupon, coupon_id)
    if not coupon:
        raise HTTPException(status_code=404, detail="Coupon not found.")
    code = payload.code.upper()
    duplicate = db.execute(
        select(SubscriptionCoupon.id).where(
            SubscriptionCoupon.code == code,
            SubscriptionCoupon.id != coupon.id,
        )
    ).first()
    if duplicate:
        raise HTTPException(status_code=409, detail="A coupon with this code already exists.")
    if payload.plan_id and not db.get(SubscriptionPlan, payload.plan_id):
        raise HTTPException(status_code=404, detail="Coupon plan not found.")
    if payload.max_redemptions is not None and payload.max_redemptions < coupon.redemption_count:
        raise HTTPException(status_code=400, detail="Maximum redemptions cannot be lower than uses already recorded.")
    before = {"code": coupon.code, "discount_type": coupon.discount_type, "discount_value": str(coupon.discount_value)}
    for key, value in payload.model_dump(exclude={"code"}).items():
        setattr(coupon, key, value)
    coupon.code = code
    _audit(
        db,
        admin,
        "coupon_updated",
        "coupon",
        coupon.id,
        {"before": before, "after": {"code": coupon.code, "discount_type": coupon.discount_type, "discount_value": str(coupon.discount_value)}},
    )
    db.commit()
    db.refresh(coupon)
    return coupon


@router.get("/subscriptions", response_model=list[SubscriptionResponse])
def admin_list_subscriptions(
    db: Session = Depends(get_db),
    _admin: User = Depends(_require_platform_admin),
):
    rows = db.execute(
        select(LabSubscription, SubscriptionPlan.name, Lab.name)
        .join(SubscriptionPlan, SubscriptionPlan.id == LabSubscription.plan_id)
        .join(Lab, Lab.id == LabSubscription.lab_id)
        .order_by(LabSubscription.created_at.desc())
        .limit(500)
    ).all()
    return [_subscription_response(item, plan_name, lab_name) for item, plan_name, lab_name in rows]


@router.patch("/subscriptions/{subscription_id}", response_model=SubscriptionResponse)
def update_subscription(
    subscription_id: uuid.UUID,
    payload: SubscriptionAdminUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(_require_platform_admin),
):
    item = db.get(LabSubscription, subscription_id)
    if not item:
        raise HTTPException(status_code=404, detail="Subscription not found.")
    allowed_transitions = {
        "pending_payment": {"active", "cancelled"},
        "active": {"past_due", "cancelled", "expired"},
        "past_due": {"active", "cancelled", "expired"},
        "cancelled": set(),
        "expired": set(),
    }
    if payload.status != item.status and payload.status not in allowed_transitions[item.status]:
        raise HTTPException(status_code=409, detail="This subscription status transition is not allowed.")
    before = {
        "status": item.status,
        "payment_status": item.payment_status,
        "payment_reference": item.payment_reference,
        "period_start": item.period_start.isoformat() if item.period_start else None,
        "period_end": item.period_end.isoformat() if item.period_end else None,
    }
    update = payload.model_dump()
    for key, value in update.items():
        setattr(item, key, value)
    item.payment_marked_by_id = admin.id
    _audit(
        db,
        admin,
        "subscription_updated",
        "subscription",
        item.id,
        {
            "lab_id": str(item.lab_id),
            "before": before,
            "after": {
                "status": item.status,
                "payment_status": item.payment_status,
                "payment_reference": item.payment_reference,
                "period_start": item.period_start.isoformat() if item.period_start else None,
                "period_end": item.period_end.isoformat() if item.period_end else None,
            },
        },
    )
    db.commit()
    db.refresh(item)
    plan = db.get(SubscriptionPlan, item.plan_id)
    lab = db.get(Lab, item.lab_id)
    if not plan or not lab:
        raise HTTPException(status_code=500, detail="Subscription references unavailable billing records.")
    return _subscription_response(item, plan.name, lab.name)


@router.get("/audit")
def billing_audit(
    db: Session = Depends(get_db),
    _admin: User = Depends(_require_platform_admin),
):
    rows = db.execute(
        select(PlatformBillingAudit).order_by(PlatformBillingAudit.created_at.desc()).limit(500)
    ).scalars().all()
    return [
        {
            "id": row.id,
            "actor_id": row.actor_id,
            "action": row.action,
            "target_type": row.target_type,
            "target_id": row.target_id,
            "details": row.details,
            "created_at": row.created_at,
        }
        for row in rows
    ]
