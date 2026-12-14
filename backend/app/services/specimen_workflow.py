import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models.intake import Intake, SpecimenEvent
from ..models.lab import LabTest
from ..models.user import User
from ..schemas.intake import IntakeStatusEnum


_TAT_PATTERN = re.compile(
    r"^\s*(\d+(?:\.\d+)?)\s*(?:-\s*(\d+(?:\.\d+)?)\s*|to\s+(\d+(?:\.\d+)?)\s*)?"
    r"(minutes?|mins?|min|m|hours?|hrs?|hr|h|days?|day|d)\s*$",
    re.IGNORECASE,
)


def _tat_duration(value: str, test_name: str) -> timedelta:
    match = _TAT_PATTERN.fullmatch(value or "")
    if not match:
        raise ValueError(
            f"Test {test_name} has an unsupported turnaround time. "
            "Set it in minutes, hours, or days before receiving the sample."
        )

    amount = max(
        float(match.group(1)),
        float(match.group(2) or match.group(3) or match.group(1)),
    )
    unit = match.group(4).lower()
    if unit.startswith("m"):
        return timedelta(minutes=amount)
    if unit.startswith("h"):
        return timedelta(hours=amount)
    return timedelta(days=amount)


def calculate_turnaround_due_at(
    db: Session,
    intake: Intake,
    received_at: datetime,
) -> datetime:
    test_ids = []
    for test_id in intake.test_ids or []:
        try:
            test_ids.append(uuid.UUID(str(test_id)))
        except ValueError as error:
            raise ValueError("This intake contains an invalid test selection.") from error

    if not test_ids:
        raise ValueError("Add at least one test before receiving the sample.")

    tests = db.execute(
        select(LabTest).where(
            LabTest.id.in_(test_ids),
            LabTest.lab_id == intake.lab_id,
        )
    ).scalars().all()
    if len(tests) != len(set(test_ids)):
        raise ValueError("One or more selected tests are no longer available.")

    durations = [_tat_duration(test.tat, test.name) for test in tests]
    normalized_received_at = (
        received_at.replace(tzinfo=timezone.utc)
        if received_at.tzinfo is None
        else received_at
    )
    return normalized_received_at + max(durations)


def record_specimen_event(
    db: Session,
    intake: Intake,
    user: Optional[User],
    action: str,
    from_status: Optional[IntakeStatusEnum],
    to_status: IntakeStatusEnum,
    reason: Optional[str] = None,
    occurred_at: Optional[datetime] = None,
) -> None:
    db.add(
        SpecimenEvent(
            lab_id=intake.lab_id,
            intake_id=intake.id,
            actor_id=user.id if user else None,
            actor_name=user.full_name if user else "System",
            action=action,
            from_status=from_status.value if from_status else None,
            to_status=to_status.value,
            reason=reason,
            created_at=occurred_at or datetime.now(timezone.utc),
        )
    )


def transition_specimen(
    db: Session,
    intake: Intake,
    user: Optional[User],
    to_status: IntakeStatusEnum,
    action: str,
    reason: Optional[str] = None,
    occurred_at: Optional[datetime] = None,
) -> None:
    now = occurred_at or datetime.now(timezone.utc)
    previous_status = intake.status
    turnaround_due_at = None
    if to_status == IntakeStatusEnum.SAMPLE_RECEIVED:
        turnaround_due_at = calculate_turnaround_due_at(db, intake, now)
    intake.status = to_status

    if to_status == IntakeStatusEnum.SAMPLE_COLLECTED:
        intake.sample_collection_date = now
        intake.sample_received_at = None
        intake.processing_started_at = None
        intake.verification_started_at = None
        intake.ready_at = None
        intake.turnaround_due_at = None
        intake.rejection_reason = None
    elif to_status == IntakeStatusEnum.SAMPLE_RECEIVED:
        intake.sample_received_at = now
        intake.processing_started_at = None
        intake.verification_started_at = None
        intake.ready_at = None
        intake.turnaround_due_at = turnaround_due_at
        intake.rejection_reason = None
    elif to_status == IntakeStatusEnum.SAMPLE_REJECTED:
        intake.rejection_reason = reason
        intake.turnaround_due_at = None
    elif to_status == IntakeStatusEnum.PROCESSING:
        intake.processing_started_at = now
    elif to_status == IntakeStatusEnum.VERIFICATION:
        intake.verification_started_at = now
    elif to_status == IntakeStatusEnum.READY:
        intake.ready_at = now
    elif to_status == IntakeStatusEnum.COMPLETED:
        intake.completed_at = now
    elif to_status == IntakeStatusEnum.CANCELLED:
        intake.cancelled_at = now

    record_specimen_event(
        db,
        intake,
        user,
        action,
        previous_status,
        to_status,
        reason,
        now,
    )
