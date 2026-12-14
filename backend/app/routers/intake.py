import uuid
import logging
from collections import Counter
from datetime import date, datetime, time, timedelta, timezone
from typing import List, Literal, Optional
from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException, status, Query
from fastapi.responses import JSONResponse
from fastapi.encoders import jsonable_encoder

from ..services.billing_service import compute_invoice_totals
# from services.sequence_service import get_next_accession_number
from ..services.sequence_service import get_next_accession_number
from sqlalchemy import String, and_, cast, func, or_, select, exc
from sqlalchemy.orm import Session

from ..core.database import get_db
from ..api.deps import require_lab_permission
from ..models.user import User
from ..models.intake import Intake, SpecimenEvent
from ..models.lab import LabTest
from ..models.payment_collection import PaymentCollection
from ..models.report import LabReport
from ..models.doctor import Doctor
from ..schemas.auth import TokenPayload
from ..schemas.intake import (
    IntakeCreate, IntakeUpdate, IntakeResponse,
    IntakeHistoryResponse, SpecimenEventResponse, PaymentStatusEnum, PaymentMethodEnum,
    IntakeStatusEnum, DiscountTypeEnum, PaymentCollectionResponse
)
from ..schemas.dashboard import DashboardAnalyticsResponse
from ..services.specimen_workflow import (
    record_specimen_event,
    transition_specimen,
)

logger = logging.getLogger("security_audit")
router = APIRouter(prefix="/intakes")


def calculate_payment_status(net_amount: Decimal, paid_amount: Decimal) -> PaymentStatusEnum:
    if paid_amount >= net_amount and net_amount > 0: return PaymentStatusEnum.PAID
    elif paid_amount > 0: return PaymentStatusEnum.PARTIAL
    return PaymentStatusEnum.UNPAID


@router.post("", response_model=IntakeResponse, status_code=status.HTTP_201_CREATED)
def create_intake(
    payload: IntakeCreate,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("manage_intakes"))
    ):
    user_uuid = uuid.UUID(token.sub)
    user = db.execute(select(User).where(User.id == user_uuid)).scalar()
    stat = []
    if user:
        lab_id = user.default_lab.id
        lab_name = user.default_lab.name
        stat = user.default_lab.last_stat
        accession_string = get_next_accession_number(db, lab_id, lab_name, stat)

        if lab_id:
            referring_doctor = None
            referring_doctor_id = payload.clinical.doctor_id
            if referring_doctor_id:
                doctor = db.execute(
                    select(Doctor).where(
                        Doctor.id == referring_doctor_id,
                        Doctor.lab_id == lab_id,
                        Doctor.is_active.is_(True),
                    )
                ).scalar_one_or_none()
                if not doctor:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail="The selected referring doctor is not active in this laboratory.",
                    )
                referring_doctor = doctor.name
            else:
                referring_doctor = payload.clinical.doctor_reference

            # 1. ZERO-TRUST PRICING: Fetch exact prices from the DB
            tests = db.execute(
                select(LabTest).where(
                    LabTest.id.in_(payload.clinical.test_ids),
                    LabTest.lab_id == lab_id, 
                    LabTest.is_active == True
                )
            ).scalars().all()

            if len(tests) != len(payload.clinical.test_ids):
                raise HTTPException(status_code=400, detail="One or more tests are invalid or inactive.")

            # gross_amount = sum((t.price or Decimal('0.00') for t in tests), Decimal('0.00'))
            
            # # 2. Calculate Secure Discounts
            # discount_amount = Decimal('0.00')
            # if payload.billing.discount_type == DiscountTypeEnum.PERCENTAGE:
            #     discount_amount = (payload.billing.discount_value / Decimal('100.00')) * gross_amount
            # elif payload.billing.discount_type == DiscountTypeEnum.FLAT:
            #     discount_amount = payload.billing.discount_value
                
            # if discount_amount > gross_amount:
            #     raise HTTPException(status_code=400, detail="Discount cannot exceed gross amount.")

            # net_amount = gross_amount - discount_amount
            # paid_amount = payload.billing.paid_amount or Decimal('0.00')
            
            # if paid_amount > net_amount:
            #     raise HTTPException(status_code=400, detail="Collected amount cannot exceed the net bill.")

            # balance_due = net_amount - paid_amount
            # payment_status = calculate_payment_status(net_amount, paid_amount)

            invoice = compute_invoice_totals(
                db, 
                lab_id,
                payload.clinical.test_ids, 
                payload.billing.discount_type,
                payload.billing.discount_value,
                payload.billing.paid_amount
            )

            # 3. CONCURRENCY RETRY LOOP
            MAX_RETRIES = 3
            for attempt in range(MAX_RETRIES):
                try:
                    # Flatten the nested payload into the flat database model
                    new_intake = Intake(
                        lab_id=lab_id,
                        created_by=user_uuid,
                        accession_number=accession_string,
                        
                        # Patient Data
                        patient_name=payload.patient.name,
                        patient_phone=payload.patient.phone,
                        patient_email=(
                            str(payload.patient.email).strip().lower()
                            if payload.patient.email
                            else None
                        ),
                        patient_age=payload.patient.age,
                        patient_gender=payload.patient.gender,
                        patient_address=payload.patient.address,
                        
                        # Clinical Data
                        priority=payload.clinical.priority,
                        referring_doctor=referring_doctor,
                        referring_doctor_id=referring_doctor_id,
                        clinical_notes=payload.clinical.clinical_notes,
                        test_ids=[str(t_id) for t_id in payload.clinical.test_ids],
                        tests=[str(test.code) for test in tests],
                        
                        # Financial Data
                        payment_status=invoice["payment_status"],
                        payment_method=payload.billing.payment_method,
                        discount_type=payload.billing.discount_type,
                        discount_value=payload.billing.discount_value,
                        gross_amount=invoice["gross_amount"],
                        discount_amount=invoice["discount_amount"],
                        net_amount=invoice["net_amount"],
                        paid_amount=invoice["paid_amount"],
                        balance_due=invoice["balance_due"]
                    )
                    
                    db.add(new_intake)
                    db.flush()
                    if invoice["paid_amount"] > 0:
                        db.add(
                            PaymentCollection(
                                lab_id=lab_id,
                                intake_id=new_intake.id,
                                collected_by_id=user_uuid,
                                amount=invoice["paid_amount"],
                                payment_method=payload.billing.payment_method.value,
                            )
                        )
                    record_specimen_event(
                        db,
                        new_intake,
                        user,
                        "registered",
                        None,
                        IntakeStatusEnum.REGISTERED,
                    )
                    db.commit()      
                    db.refresh(new_intake)
                    return new_intake
                    
                except exc.IntegrityError:
                    db.rollback()
                    if attempt == MAX_RETRIES - 1:
                        raise HTTPException(status_code=409, detail="High server traffic. Please click save again.")

    return {"status": "Error", "code": 401}


@router.get("", response_model=List[IntakeResponse])
def list_intakes(
    status: Optional[IntakeStatusEnum] = Query(None),
    phone: Optional[str] = Query(None, description="Search returning patient history"),
    exclude_completed: bool = Query(False),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("view_intakes"))
):
    user_uuid = uuid.UUID(token.sub)
    user_lab_id = db.execute(select(User.default_lab_id).where(User.id == user_uuid)).scalar()

    stmt = select(Intake).where(Intake.lab_id == user_lab_id)

    if status: stmt = stmt.where(Intake.status == status)
    if exclude_completed:
        stmt = stmt.where(
            Intake.status.notin_(
                [IntakeStatusEnum.COMPLETED, IntakeStatusEnum.CANCELLED]
            )
        )
    if phone: stmt = stmt.where(Intake.patient_phone.ilike(f"%{phone}%"))

    stmt = stmt.order_by(Intake.intake_date.desc()).limit(limit).offset(offset)
    
    return  db.execute(stmt).scalars().all()


@router.get("/history", response_model=IntakeHistoryResponse)
def list_completed_intake_history(
    search: Optional[str] = Query(None, max_length=150),
    date_from: Optional[date] = Query(None),
    date_to: Optional[date] = Query(None),
    record_type: Literal["all", "completed", "cancelled"] = Query("all"),
    limit: int = Query(25, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("view_intakes")),
):
    user_uuid = uuid.UUID(token.sub)
    user_lab_id = db.execute(
        select(User.default_lab_id).where(User.id == user_uuid)
    ).scalar()

    latest_released_at = (
        select(func.max(LabReport.released_at))
        .where(
            LabReport.intake_id == Intake.id,
            LabReport.status == "released",
        )
        .correlate(Intake)
        .scalar_subquery()
    )
    latest_released_version = (
        select(func.max(LabReport.version_number))
        .where(
            LabReport.intake_id == Intake.id,
            LabReport.status == "released",
        )
        .correlate(Intake)
        .scalar_subquery()
    )
    completion_date = func.coalesce(
        latest_released_at,
        Intake.cancelled_at,
        Intake.updated_at,
        Intake.intake_date,
    )
    has_released_report = (
        select(LabReport.id)
        .where(
            LabReport.intake_id == Intake.id,
            LabReport.status == "released",
        )
        .exists()
    )
    completed_filter = and_(
        Intake.status == IntakeStatusEnum.COMPLETED,
        Intake.balance_due <= 0,
        has_released_report,
    )
    cancelled_filter = and_(
        Intake.status == IntakeStatusEnum.CANCELLED,
        ~has_released_report,
    )
    filters = [
        Intake.lab_id == user_lab_id,
        Intake.is_deleted.is_(False),
    ]
    if record_type == "completed":
        filters.append(completed_filter)
    elif record_type == "cancelled":
        filters.append(cancelled_filter)
    else:
        filters.append(or_(completed_filter, cancelled_filter))

    if search and search.strip():
        search_pattern = f"%{search.strip()}%"
        filters.append(
            or_(
                Intake.patient_name.ilike(search_pattern),
                Intake.patient_phone.ilike(search_pattern),
                Intake.accession_number.ilike(search_pattern),
                Intake.referring_doctor.ilike(search_pattern),
                cast(Intake.tests, String).ilike(search_pattern),
            )
        )

    if date_from and date_to and date_from > date_to:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="The start date must be on or before the end date.",
        )
    if date_from:
        filters.append(func.date(completion_date) >= date_from.isoformat())
    if date_to:
        filters.append(func.date(completion_date) <= date_to.isoformat())

    total = db.execute(
        select(func.count(Intake.id)).where(*filters)
    ).scalar_one()
    rows = db.execute(
        select(Intake, latest_released_at, latest_released_version)
        .where(*filters)
        .order_by(completion_date.desc(), Intake.intake_date.desc())
        .limit(limit)
        .offset(offset)
    ).all()

    return {
        "items": [
            {
                "intake": intake,
                "released_at": released_at,
                "report_version_number": report_version_number,
            }
            for intake, released_at, report_version_number in rows
        ],
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@router.get("/analytics", response_model=DashboardAnalyticsResponse)
def get_dashboard_analytics(
    period_days: int = Query(30, ge=7, le=90),
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("view_intakes")),
):
    lab_id = db.execute(
        select(User.default_lab_id).where(User.id == uuid.UUID(token.sub))
    ).scalar_one_or_none()
    if not lab_id:
        raise HTTPException(status_code=400, detail="No active laboratory workspace found.")

    today = datetime.now(timezone.utc).date()
    start_date = today - timedelta(days=period_days - 1)
    start_at = datetime.combine(start_date, time.min, tzinfo=timezone.utc)
    end_at = datetime.combine(today + timedelta(days=1), time.min, tzinfo=timezone.utc)
    activity_by_day = {
        start_date + timedelta(days=offset): {
            "intake_count": 0,
            "reports_released": 0,
            "payments_collected": Decimal("0.00"),
        }
        for offset in range(period_days)
    }

    intake_rows = db.execute(
        select(Intake.intake_date, Intake.tests).where(
            Intake.lab_id == lab_id,
            Intake.is_deleted.is_(False),
            Intake.intake_date >= start_at,
            Intake.intake_date < end_at,
        )
    ).all()
    test_counts = Counter()
    for intake_date, test_names in intake_rows:
        activity_by_day[intake_date.date()]["intake_count"] += 1
        if isinstance(test_names, list):
            test_counts.update(
                name for name in test_names if isinstance(name, str) and name
            )

    test_labels = {}
    if test_counts:
        test_labels = dict(
            db.execute(
                select(LabTest.code, LabTest.name).where(
                    LabTest.lab_id == lab_id,
                    LabTest.code.in_(list(test_counts.keys())),
                )
            ).all()
        )

    released_rows = db.execute(
        select(LabReport.released_at).where(
            LabReport.lab_id == lab_id,
            LabReport.status == "released",
            LabReport.released_at >= start_at,
            LabReport.released_at < end_at,
        )
    ).scalars().all()
    for released_at in released_rows:
        released_date = released_at.date()
        if released_date in activity_by_day:
            activity_by_day[released_date]["reports_released"] += 1

    collection_rows = db.execute(
        select(PaymentCollection.amount, PaymentCollection.created_at).where(
            PaymentCollection.lab_id == lab_id,
            PaymentCollection.created_at >= start_at,
            PaymentCollection.created_at < end_at,
        )
    ).all()
    collected_total = Decimal("0.00")
    for amount, created_at in collection_rows:
        collected_total += amount
        collection_date = created_at.date()
        if collection_date in activity_by_day:
            activity_by_day[collection_date]["payments_collected"] += amount

    workflow_rows = db.execute(
        select(Intake.status, func.count(Intake.id))
        .where(
            Intake.lab_id == lab_id,
            Intake.is_deleted.is_(False),
            Intake.status.notin_(
                [IntakeStatusEnum.COMPLETED, IntakeStatusEnum.CANCELLED]
            ),
        )
        .group_by(Intake.status)
    ).all()
    workflow_counts = {workflow_status: count for workflow_status, count in workflow_rows}
    workflow_statuses = [
        IntakeStatusEnum.REGISTERED,
        IntakeStatusEnum.SAMPLE_COLLECTED,
        IntakeStatusEnum.SAMPLE_RECEIVED,
        IntakeStatusEnum.SAMPLE_REJECTED,
        IntakeStatusEnum.PROCESSING,
        IntakeStatusEnum.VERIFICATION,
        IntakeStatusEnum.READY,
    ]

    registered_count = db.execute(
        select(func.count(Intake.id)).where(
            Intake.lab_id == lab_id,
            Intake.is_deleted.is_(False),
            Intake.intake_date >= start_at,
            Intake.intake_date < end_at,
        )
    ).scalar_one()
    outstanding_balance = db.execute(
        select(func.coalesce(func.sum(Intake.balance_due), 0)).where(
            Intake.lab_id == lab_id,
            Intake.is_deleted.is_(False),
            Intake.status != IntakeStatusEnum.CANCELLED,
            Intake.balance_due > 0,
        )
    ).scalar_one()
    turnaround_rows = db.execute(
        select(Intake.sample_received_at, Intake.completed_at).where(
            Intake.lab_id == lab_id,
            Intake.is_deleted.is_(False),
            Intake.status == IntakeStatusEnum.COMPLETED,
            Intake.completed_at >= start_at,
            Intake.completed_at < end_at,
            Intake.sample_received_at.is_not(None),
        )
    ).all()
    turnaround_hours = [
        (completed_at - received_at).total_seconds() / 3600
        for received_at, completed_at in turnaround_rows
        if completed_at >= received_at
    ]
    recent_intakes = db.execute(
        select(Intake)
        .where(
            Intake.lab_id == lab_id,
            Intake.is_deleted.is_(False),
            Intake.intake_date >= start_at,
            Intake.intake_date < end_at,
        )
        .order_by(Intake.intake_date.desc())
        .limit(6)
    ).scalars().all()

    return {
        "period_days": period_days,
        "start_date": start_date,
        "end_date": today,
        "metrics": {
            "intakes_registered": registered_count,
            "reports_released": len(released_rows),
            "payments_collected": collected_total,
            "outstanding_balance": outstanding_balance,
            "active_queue": sum(workflow_counts.values()),
            "ready_queue": workflow_counts.get(IntakeStatusEnum.READY, 0),
            "average_turnaround_hours": (
                round(sum(turnaround_hours) / len(turnaround_hours), 1)
                if turnaround_hours
                else None
            ),
        },
        "daily_activity": [
            {"date": activity_date, **activity}
            for activity_date, activity in activity_by_day.items()
        ],
        "workflow": [
            {"status": workflow_status, "count": workflow_counts.get(workflow_status, 0)}
            for workflow_status in workflow_statuses
        ],
        "top_tests": [
            {"name": test_labels.get(code, code), "count": count}
            for code, count in test_counts.most_common(5)
        ],
        "recent_intakes": recent_intakes,
    }


@router.get(
    "/{intake_id}/payments",
    response_model=list[PaymentCollectionResponse],
)
def list_payment_collections(
    intake_id: uuid.UUID,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("view_intakes")),
):
    lab_id = db.execute(
        select(User.default_lab_id).where(User.id == uuid.UUID(token.sub))
    ).scalar_one_or_none()
    intake = db.execute(
        select(Intake).where(
            Intake.id == intake_id,
            Intake.lab_id == lab_id,
            Intake.is_deleted.is_(False),
        )
    ).scalar_one_or_none()
    if not intake:
        raise HTTPException(status_code=404, detail="Intake order not found.")

    payments = db.execute(
        select(PaymentCollection)
        .where(
            PaymentCollection.intake_id == intake.id,
            PaymentCollection.lab_id == lab_id,
        )
        .order_by(PaymentCollection.created_at.desc())
    ).scalars().all()
    return [
        {
            "id": payment.id,
            "intake_id": payment.intake_id,
            "amount": payment.amount,
            "payment_method": payment.payment_method,
            "collector_name": payment.collector.full_name if payment.collector else None,
            "created_at": payment.created_at,
        }
        for payment in payments
    ]


@router.get(
    "/{intake_id}/specimen-events",
    response_model=List[SpecimenEventResponse],
)
def list_specimen_events(
    intake_id: uuid.UUID,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("view_intakes")),
):
    user_uuid = uuid.UUID(token.sub)
    user_lab_id = db.execute(
        select(User.default_lab_id).where(User.id == user_uuid)
    ).scalar()
    intake = db.execute(
        select(Intake).where(
            Intake.id == intake_id,
            Intake.lab_id == user_lab_id,
            Intake.is_deleted.is_(False),
        )
    ).scalar_one_or_none()
    if not intake:
        raise HTTPException(status_code=404, detail="Intake order not found.")

    events = db.execute(
        select(SpecimenEvent)
        .where(
            SpecimenEvent.intake_id == intake.id,
            SpecimenEvent.lab_id == user_lab_id,
        )
        .order_by(SpecimenEvent.created_at.asc(), SpecimenEvent.id.asc())
    ).scalars().all()
    return events


@router.get("/{intake_id}", response_model=IntakeResponse)
def get_intake(
    intake_id: uuid.UUID,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("manage_intakes"))
):
    user_uuid = uuid.UUID(token.sub)
    user_lab_id = db.execute(select(User.default_lab_id).where(User.id == user_uuid)).scalar()

    intake = db.execute(select(Intake).where(Intake.id == intake_id, Intake.lab_id == user_lab_id)).scalars().first()
    if not intake: raise HTTPException(status_code=404, detail="Order not found.")

    return intake


@router.put("/{intake_id}", response_model=IntakeResponse)
def update_intake(
    intake_id: str,
    payload: IntakeUpdate,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("manage_intakes"))
):
    """
    Safely updates clinical logistics for an active intake order.
    Enforces multi-tenant scoping, state locks, and audit tracking.
    """
    user_uuid = uuid.UUID(token.sub)
    user_lab_id = db.execute(select(User.default_lab_id).where(User.id == user_uuid)).scalar()
    
    intake_id = str(intake_id).replace("-", "")
    
    # 1. Multi-Tenant Scoping & Existence Check
    intake = db.execute(
        select(Intake).where(
            Intake.id == uuid.UUID(intake_id),
            Intake.lab_id == user_lab_id,
            Intake.is_deleted == False
        ).with_for_update()
    ).scalar_one_or_none()

    if not intake:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Intake order not found."
        )

    requested_fields = payload.model_fields_set
    if intake.status == IntakeStatusEnum.COMPLETED and requested_fields:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot modify a completed intake order. Use an amendment workflow instead."
        )
    if intake.status == IntakeStatusEnum.CANCELLED and requested_fields:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot modify a cancelled intake order."
        )

    detail_fields = {
        "patient_name",
        "patient_phone",
        "patient_age",
        "patient_gender",
        "patient_address",
        "referring_doctor_id",
        "clinical_notes",
        "priority",
        "test_ids",
        "tests",
        "patient_email",
    }
    if requested_fields.intersection(detail_fields) and intake.status not in {
        IntakeStatusEnum.REGISTERED,
        IntakeStatusEnum.PROCESSING,
    }:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Patient and test details can only be edited while registered or processing.",
        )

    if payload.rejection_reason and payload.status != IntakeStatusEnum.SAMPLE_REJECTED:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="A rejection reason is only accepted when rejecting a sample.",
        )

    if (
        "status" in requested_fields
        and payload.status == IntakeStatusEnum.SAMPLE_REJECTED
        and not payload.rejection_reason
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="A reason is required to reject a sample.",
        )

    if "status" in requested_fields and payload.status and payload.status != intake.status:
        allowed_transitions = {
            IntakeStatusEnum.REGISTERED: {
                IntakeStatusEnum.SAMPLE_COLLECTED,
            },
            IntakeStatusEnum.SAMPLE_COLLECTED: {
                IntakeStatusEnum.SAMPLE_RECEIVED,
                IntakeStatusEnum.SAMPLE_REJECTED,
            },
            IntakeStatusEnum.SAMPLE_REJECTED: {
                IntakeStatusEnum.SAMPLE_COLLECTED,
            },
            IntakeStatusEnum.SAMPLE_RECEIVED: {
                IntakeStatusEnum.PROCESSING,
                IntakeStatusEnum.SAMPLE_REJECTED,
            },
            IntakeStatusEnum.PROCESSING: {
                IntakeStatusEnum.SAMPLE_REJECTED,
            },
        }
        if payload.status not in allowed_transitions.get(intake.status, set()):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This specimen workflow transition is not allowed."
            )
        try:
            transition_specimen(
                db,
                intake,
                db.get(User, user_uuid),
                payload.status,
                payload.status.value,
                payload.rejection_reason,
            )
        except ValueError as error:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(error),
            ) from error

    if payload.patient_name is not None:
        intake.patient_name = payload.patient_name.strip()
    if payload.patient_phone is not None:
        intake.patient_phone = payload.patient_phone.strip()
    if payload.patient_age is not None:
        intake.patient_age = payload.patient_age
    if payload.patient_gender is not None:
        intake.patient_gender = payload.patient_gender
    if "patient_address" in requested_fields:
        intake.patient_address = payload.patient_address.strip() if payload.patient_address else None
    if "clinical_notes" in requested_fields:
        intake.clinical_notes = payload.clinical_notes.strip() if payload.clinical_notes else None

    if "patient_email" in requested_fields:
        intake.patient_email = (
            str(payload.patient_email).strip().lower()
            if payload.patient_email
            else None
        )

    if payload.priority:
        intake.priority = payload.priority

    if "referring_doctor_id" in requested_fields:
        if payload.referring_doctor_id:
            doctor = db.execute(
                select(Doctor).where(
                    Doctor.id == payload.referring_doctor_id,
                    Doctor.lab_id == user_lab_id,
                    Doctor.is_active.is_(True),
                )
            ).scalar_one_or_none()
            if not doctor:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Select an active referring doctor from this lab.",
                )
            intake.referring_doctor_id = doctor.id
            intake.referring_doctor = doctor.name
        else:
            intake.referring_doctor_id = None
            intake.referring_doctor = None

    if payload.test_ids is not None:
        test_ids = [str(uuid.UUID(str(t_id))) for t_id in payload.test_ids]
        intake.test_ids = test_ids
        if payload.tests is not None:
            intake.tests = list(payload.tests)

        billing = payload.billing
        discount_type = billing.discount_type if billing else intake.discount_type
        discount_value = billing.discount_value if billing else intake.discount_value
        paid_amount = (
            billing.paid_amount
            if billing and billing.paid_amount is not None
            else intake.paid_amount
        )

        invoice = compute_invoice_totals(
            db, 
            user_lab_id,
            payload.test_ids, 
            discount_type,
            discount_value,
            paid_amount,
        )

        intake.gross_amount = invoice["gross_amount"]
        intake.discount_amount = invoice["discount_amount"]
        intake.net_amount = invoice["net_amount"]
        intake.paid_amount = invoice["paid_amount"]
        intake.balance_due = invoice["balance_due"]
        intake.payment_status = invoice["payment_status"]

    if payload.billing:
        billing_test_ids = [
            uuid.UUID(str(test_id)) for test_id in intake.test_ids
        ]
        invoice = compute_invoice_totals(
            db,
            user_lab_id,
            billing_test_ids,
            payload.billing.discount_type,
            payload.billing.discount_value,
            payload.billing.paid_amount,
        )
        intake.discount_type = payload.billing.discount_type
        intake.discount_value = payload.billing.discount_value
        intake.gross_amount = invoice["gross_amount"]
        intake.discount_amount = invoice["discount_amount"]
        intake.net_amount = invoice["net_amount"]
        intake.paid_amount = invoice["paid_amount"]
        intake.balance_due = invoice["balance_due"]
        intake.payment_status = invoice["payment_status"]
        intake.payment_method = payload.billing.payment_method

    if payload.additional_payment is not None and (
        payload.billing is not None or payload.test_ids is not None
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Collect a balance separately from billing or test changes.",
        )

    if payload.additional_payment is not None:
        if payload.additional_payment > intake.balance_due:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Payment exceeds the remaining balance of {intake.balance_due}.",
            )
        if not payload.payment_method or payload.payment_method == PaymentMethodEnum.NONE:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Choose a payment method when collecting a balance.",
            )
        intake.paid_amount += payload.additional_payment
        intake.balance_due -= payload.additional_payment
        intake.payment_status = calculate_payment_status(
            Decimal(intake.net_amount),
            Decimal(intake.paid_amount),
        )
        intake.payment_method = payload.payment_method
        db.add(
            PaymentCollection(
                lab_id=intake.lab_id,
                intake_id=intake.id,
                collected_by_id=user_uuid,
                amount=payload.additional_payment,
                payment_method=payload.payment_method.value,
            )
        )

    if intake.status == IntakeStatusEnum.READY and intake.balance_due <= 0:
        latest_report_status = db.execute(
            select(LabReport.status)
            .where(LabReport.intake_id == intake.id)
            .order_by(LabReport.version_number.desc())
            .limit(1)
        ).scalar_one_or_none()
        if latest_report_status == "released":
            transition_specimen(
                db,
                intake,
                db.get(User, user_uuid),
                IntakeStatusEnum.COMPLETED,
                "payment_settled",
            )
    db.commit()
    db.refresh(intake)
    return intake


# @router.put("/{intake_id}", response_model=IntakeResponse)
# def update_intake(
#     intake_id: uuid.UUID,
#     payload: IntakeUpdate,
#     db: Session = Depends(get_db),
#     token: TokenPayload = Depends(require_lab_permission("manage_intakes"))
# ):
#     user_uuid = uuid.UUID(token.sub)
#     user_lab_id = db.execute(select(User.default_lab_id).where(User.id == user_uuid)).scalar()

#     intake = db.execute(select(Intake).where(Intake.id == intake_id, Intake.lab_id == user_lab_id)).scalars().first()
#     if not intake: raise HTTPException(status_code=404, detail="Order not found.")

#     update_data = payload.model_dump(exclude_unset=True)

#     if payload.additional_payment is not None and payload.additional_payment > 0:
#         new_paid = intake.paid_amount + payload.additional_payment
#         if new_paid > intake.net_amount:
#             raise HTTPException(status_code=400, detail=f"Overpayment. Max remaining balance is ₹{intake.balance_due}")
            
#         intake.paid_amount = new_paid
#         intake.balance_due = intake.net_amount - new_paid
#         intake.payment_status = calculate_payment_status(intake.net_amount, new_paid)
#         del update_data['additional_payment'] 

#     if "test_ids" in update_data and update_data["test_ids"] is not None:
#         update_data["test_ids"] = [str(t_id) for t_id in update_data["test_ids"]]

#     for key, value in update_data.items():
#         setattr(intake, key, value)
        
#     db.commit()
#     db.refresh(intake)
#     return intake


@router.delete("/{intake_id}", status_code=status.HTTP_204_NO_CONTENT)
def cancel_intake(
    intake_id: uuid.UUID,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("manage_intakes"))
):
    user_uuid = uuid.UUID(token.sub)
    user_lab_id = db.execute(select(User.default_lab_id).where(User.id == user_uuid)).scalar()

    intake = db.execute(select(Intake).where(Intake.id == intake_id, Intake.lab_id == user_lab_id)).scalars().first()
    if not intake: raise HTTPException(status_code=404, detail="Order not found.")
    has_released_report = db.execute(
        select(LabReport.id).where(
            LabReport.intake_id == intake.id,
            LabReport.status == "released",
        )
    ).scalar_one_or_none()
    if intake.status == IntakeStatusEnum.COMPLETED or has_released_report:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A released report cannot be cancelled. Create an amendment instead."
        )
    if intake.status == IntakeStatusEnum.CANCELLED:
        return None

    transition_specimen(
        db,
        intake,
        db.get(User, user_uuid),
        IntakeStatusEnum.CANCELLED,
        "cancelled",
    )
    db.commit()
    return None

    # record = [{
    #     "id": "6537e12f-81f7-4ce0-9aa8-47dd73316aad",
    #     "lab_id": "df4a557a-036e-428d-ae52-cb4b54730b6c",
    #     "accession_number": "ACC-1000",
    #     "patient_name": "New Name",
    #     "patient_phone": "9876543210",
    #     "patient_age": 28,
    #     "patient_gender": "M",
    #     "patient_address": None,
    #     "priority": "Routine",
    #     "referring_doctor": None,
    #     "clinical_notes": None,
    #     "test_ids": ["bd56f244-9a0c-4621-91b9-6032daa2e9df"],
    #     "tests": ["CBC", "Lipid", "KFT", "LFT"],
    #     "status": "registered",
    #     "intake_date": "2026-08-17T02:22:07",
    #     "sample_collection_date": None,
    #     "updated_at": "2026-09-11T01:08:13",
    #     "payment_status": "Unpaid",
    #     "payment_method": "UPI",
    #     "discount_type": "percentage",
    #     "discount_value": "10.00",
    #     "gross_amount": "350.00",
    #     "discount_amount": "35.00",
    #     "net_amount": "315.00",
    #     "paid_amount": "0.00",
    #     "balance_due": "315.00",
    # }]
    # return record