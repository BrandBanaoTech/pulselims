import logging
import hashlib
import hmac
import json
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from urllib.parse import urlencode

import anyio
import jwt
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import delete, func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload
from sqlalchemy.dialects.postgresql import insert as postgresql_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from ..api.deps import expand_lab_permissions, require_lab_permission
from ..core.config import settings
from ..core.database import get_db
from ..core.rate_limit import limiter
from ..models.doctor import Doctor
from ..models.intake import Intake
from ..models.lab import Lab, LabTest
from ..models.report import LabReport, LabReportResult, ReportVersionEvent
from ..models.report_review_presence import ReportReviewPresence
from ..models.labmembership import LabMembership, MembershipStatus
from ..models.patientportal import PatientPortalAccessSession, PatientPortalChallenge
from ..models.reportshare import ReportReviewNote, ReportShare
from ..models.testdictionary import MasterCatalogParameter, MasterCatalogTest
from ..models.user import User
from ..schemas.auth import TokenPayload
from ..schemas.intake import IntakeStatusEnum
from ..schemas.report import ReportDraftUpdate, ReportReviewPresenceInput
from ..schemas.report_sharing import (
    CreateReportShare,
    CreateReportShareResponse,
    PatientPortalLoginRequest,
    PatientPortalLoginResponse,
    PatientPortalLoginVerify,
    PatientPortalSession,
    ReportShareAccessToken,
    ReportShareSummary,
    SubmitReportReview,
    VerifyReportShare,
    ReportVerificationResponse,
)
from ..services.email_service import send_patient_portal_otp, send_report_share_email
from ..services.specimen_workflow import record_specimen_event, transition_specimen


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/reports", tags=["Reports"])
PORTAL_ROUTER = APIRouter(prefix="/patient-portal", tags=["Patient Portal"])
SHARE_TTL_HOURS = 168
SHARE_OTP_ATTEMPT_LIMIT = 5
SHARE_TOKEN_TTL_MINUTES = 15
PATIENT_PORTAL_OTP_TTL_MINUTES = 10
PATIENT_PORTAL_OTP_ATTEMPT_LIMIT = 5
PATIENT_PORTAL_SESSION_TTL_MINUTES = 30
REVIEW_PRESENCE_TTL_SECONDS = 45


def _secret_hash(value: str) -> str:
    return hashlib.sha256(
        (value + settings.SECRET_KEY).encode("utf-8")
    ).hexdigest()


def _utc_datetime(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


def _report_from_share(
    db: Session,
    share: ReportShare,
) -> tuple[LabReport, Lab, Intake, list[LabTest]]:
    report = db.execute(
        select(LabReport)
        .options(
            selectinload(LabReport.results),
            selectinload(LabReport.approved_by),
        )
        .where(
            LabReport.id == share.report_id,
            LabReport.lab_id == share.lab_id,
            LabReport.status == "released",
        )
    ).scalar_one_or_none()
    lab = db.get(Lab, share.lab_id)
    intake = db.execute(
        select(Intake).where(
            Intake.id == share.intake_id,
            Intake.lab_id == share.lab_id,
            Intake.is_deleted.is_(False),
        )
    ).scalar_one_or_none()
    if not report or not lab or not intake:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="This shared report is unavailable.",
        )

    try:
        test_ids = [uuid.UUID(str(test_id)) for test_id in (intake.test_ids or [])]
    except (TypeError, ValueError, AttributeError) as error:
        logger.exception("Invalid test IDs on shared report %s", report.id)
        raise HTTPException(status_code=409, detail="This report cannot be displayed.") from error
    tests = db.execute(
        select(LabTest)
        .options(
            selectinload(LabTest.master_test).selectinload(MasterCatalogTest.parameters),
            selectinload(LabTest.parameter_overrides),
        )
        .where(LabTest.lab_id == lab.id, LabTest.id.in_(test_ids))
    ).scalars().all()
    if len(tests) != len(test_ids):
        raise HTTPException(status_code=409, detail="This report cannot be displayed.")
    tests_by_id = {test.id: test for test in tests}
    return report, lab, intake, [tests_by_id[test_id] for test_id in test_ids]


def _decode_share_access_token(token: str, db: Session) -> ReportShare:
    try:
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM],
            options={"require": ["exp", "sub", "scope"]},
        )
        if payload.get("scope") != "report_share":
            raise jwt.InvalidTokenError("Invalid report share scope")
        share_id = uuid.UUID(payload["sub"])
    except (jwt.PyJWTError, ValueError, KeyError) as error:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Report access session has expired. Verify your email code again.",
        ) from error
    share = db.get(ReportShare, share_id)
    if (
        not share
        or share.revoked_at
        or _utc_datetime(share.expires_at) <= datetime.now(timezone.utc)
    ):
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="This shared report link has expired or been revoked.",
        )
    return share


def _format_decimal(value: Decimal | None) -> str | None:
    return format(value, "f") if value is not None else None


def _reference_label(
    reference_value: str | None,
    reference_low: Decimal | None,
    reference_high: Decimal | None,
) -> str:
    if reference_value:
        return reference_value
    if reference_low is not None and reference_high is not None:
        return f"{_format_decimal(reference_low)} - {_format_decimal(reference_high)}"
    if reference_low is not None:
        return f">= {_format_decimal(reference_low)}"
    if reference_high is not None:
        return f"<= {_format_decimal(reference_high)}"
    return ""


def _report_verification_signature(report: LabReport) -> str:
    results = sorted(
        report.results,
        key=lambda result: (
            str(result.lab_test_id),
            str(result.master_parameter_id),
        ),
    )
    snapshot = {
        "report_id": str(report.id),
        "lab_id": str(report.lab_id),
        "lab_name": report.lab.name,
        "lab_license": report.lab.license_number,
        "intake_id": str(report.intake_id),
        "accession_number": report.intake.accession_number,
        "patient_name": report.intake.patient_name,
        "patient_age": report.intake.patient_age,
        "patient_gender": report.intake.patient_gender.value,
        "version_number": report.version_number,
        "status": report.status,
        "released_at": _utc_datetime(report.released_at).isoformat(),
        "clinical_notes": report.clinical_notes or "",
        "results": [
            {
                "lab_test_id": str(result.lab_test_id),
                "test_code": result.lab_test.code,
                "test_name": result.lab_test.name,
                "parameter_id": str(result.master_parameter_id),
                "name": result.parameter_name,
                "result": result.result_value,
                "unit": result.unit,
                "reference_value": result.reference_value,
                "reference_low": _format_decimal(result.reference_low),
                "reference_high": _format_decimal(result.reference_high),
                "flag": result.flag,
                "value_type": result.value_type,
                "is_active": result.is_active,
                "show_reference": result.show_reference,
                "is_required": result.is_required,
                "display_order": result.display_order,
            }
            for result in results
        ],
    }
    canonical_snapshot = json.dumps(
        snapshot,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    ).encode("utf-8")
    return hmac.new(
        settings.SECRET_KEY.encode("utf-8"),
        canonical_snapshot,
        hashlib.sha256,
    ).hexdigest()


def _report_verification_url(report: LabReport) -> str:
    query = urlencode(
        {
            "report_id": str(report.id),
            "version": report.version_number,
            "signature": _report_verification_signature(report),
        }
    )
    return f"{settings.FRONTEND_URL.rstrip('/')}/verify-report?{query}"


def _get_report_context(
    intake_id: uuid.UUID,
    user_uuid: uuid.UUID,
    db: Session,
    lock_report: bool = False,
):
    user = db.execute(select(User).where(User.id == user_uuid)).scalar_one_or_none()
    if not user or not user.default_lab_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No active laboratory workspace found.",
        )

    lab = db.execute(
        select(Lab).where(Lab.id == user.default_lab_id, Lab.is_active.is_(True))
    ).scalar_one_or_none()
    if not lab:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Laboratory not found.")

    intake_query = select(Intake).where(
        Intake.id == intake_id,
        Intake.lab_id == lab.id,
        Intake.is_deleted.is_(False),
    )
    if lock_report:
        intake_query = intake_query.with_for_update()
    intake = db.execute(intake_query).scalar_one_or_none()
    if not intake:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")

    try:
        test_ids = [uuid.UUID(str(test_id)) for test_id in (intake.test_ids or [])]
    except (TypeError, ValueError, AttributeError) as error:
        logger.exception("Invalid test IDs on intake %s", intake.id)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This order has invalid test references and cannot be reported.",
        ) from error

    if len(test_ids) != len(set(test_ids)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This order contains duplicate test references.",
        )

    tests = db.execute(
        select(LabTest)
        .options(
            selectinload(LabTest.master_test).selectinload(MasterCatalogTest.parameters),
            selectinload(LabTest.parameter_overrides),
        )
        .where(LabTest.lab_id == lab.id, LabTest.id.in_(test_ids))
    ).scalars().all()
    tests_by_id = {test.id: test for test in tests}
    if len(tests_by_id) != len(test_ids):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="One or more ordered tests are no longer available in this laboratory.",
        )

    report_query = (
        select(LabReport)
        .options(
            selectinload(LabReport.results),
            selectinload(LabReport.updated_by),
            selectinload(LabReport.reviewed_by),
            selectinload(LabReport.approved_by),
            selectinload(LabReport.released_by),
            selectinload(LabReport.audit_events),
        )
        .where(LabReport.lab_id == lab.id, LabReport.intake_id == intake.id)
        .order_by(LabReport.version_number.desc())
        .limit(1)
    )
    if lock_report:
        report_query = report_query.with_for_update()
    report = db.execute(report_query).scalar_one_or_none()

    return user, lab, intake, [tests_by_id[test_id] for test_id in test_ids], report


def _serialize_report(lab, intake, tests, report):
    saved_results = {}
    if report:
        saved_results = {
            (result.lab_test_id, result.master_parameter_id): result
            for result in report.results
        }

    groups = []
    for test in tests:
        overrides = {
            override.master_parameter_id: override
            for override in test.parameter_overrides
        }
        parameters = []
        if test.master_test:
            for parameter in test.master_test.parameters:
                saved = saved_results.get((test.id, parameter.id))
                override = overrides.get(parameter.id)
                frozen = report and report.status in {"reviewed", "approved", "released"}
                if frozen:
                    if not saved or not saved.is_active:
                        continue
                    is_active = saved.is_active
                    show_reference = saved.show_reference
                elif report and saved:
                    is_active = saved.is_active
                    show_reference = saved.show_reference
                else:
                    is_active = override.is_active if override else True
                    show_reference = True
                if not is_active:
                    continue
                if saved:
                    unit = saved.unit
                    reference_value = saved.reference_value
                    reference_low = saved.reference_low
                    reference_high = saved.reference_high
                    value_type = saved.value_type
                    name = saved.parameter_name
                    is_required = saved.is_required
                    result_value = saved.result_value
                    flag = saved.flag
                else:
                    unit = (
                        override.unit
                        if override and override.unit is not None
                        else parameter.unit
                    )
                    reference_value = (
                        override.reference_value
                        if override and override.reference_value is not None
                        else parameter.reference_value
                    )
                    reference_low = (
                        override.reference_low
                        if override and override.reference_low is not None
                        else parameter.reference_low
                    )
                    reference_high = (
                        override.reference_high
                        if override and override.reference_high is not None
                        else parameter.reference_high
                    )
                    value_type = parameter.value_type
                    name = parameter.name
                    is_required = parameter.is_required
                    result_value = ""
                    flag = ""

                if not show_reference:
                    reference_value = None
                    reference_low = None
                    reference_high = None

                parameters.append(
                    {
                        "id": str(parameter.id),
                        "lab_test_id": str(test.id),
                        "name": name,
                        "unit": unit or "",
                        "reference_value": _reference_label(
                            reference_value,
                            reference_low,
                            reference_high,
                        ),
                        "reference_low": _format_decimal(reference_low),
                        "reference_high": _format_decimal(reference_high),
                        "value_type": value_type,
                        "is_required": is_required,
                        "result_value": result_value,
                        "flag": flag,
                    }
                )

        groups.append(
            {
                "lab_test_id": str(test.id),
                "code": test.code,
                "name": test.name,
                "department": test.department.value,
                "sample_type": test.sample_type.value,
                "parameters": parameters,
            }
        )

    return {
        "id": str(report.id) if report else None,
        "status": report.status if report else "draft",
        "verification_url": (
            _report_verification_url(report)
            if report and report.status == "released"
            else None
        ),
        "version_number": report.version_number if report else 1,
        "amended_from_id": str(report.amended_from_id) if report and report.amended_from_id else None,
        "clinical_notes": report.clinical_notes if report else "",
        "created_at": report.created_at.isoformat() if report and report.created_at else None,
        "updated_at": report.updated_at.isoformat() if report and report.updated_at else None,
        "updated_by": report.updated_by.full_name if report and report.updated_by else None,
        "reviewed_at": report.reviewed_at.isoformat() if report and report.reviewed_at else None,
        "reviewed_by": report.reviewed_by.full_name if report and report.reviewed_by else None,
        "approved_at": report.approved_at.isoformat() if report and report.approved_at else None,
        "approved_by": report.approved_by.full_name if report and report.approved_by else None,
        "released_at": report.released_at.isoformat() if report and report.released_at else None,
        "released_by": report.released_by.full_name if report and report.released_by else None,
        "history": [
            {
                "action": event.action,
                "actor_id": str(event.actor_id) if event.actor_id else None,
                "actor_name": event.actor_name,
                "created_at": event.created_at.isoformat(),
            }
            for event in (report.audit_events if report else [])
        ],
        "intake": {
            "id": str(intake.id),
            "intake_status": intake.status.value,
            "accession_number": intake.accession_number,
            "patient_name": intake.patient_name,
            "patient_age": intake.patient_age,
            "patient_gender": intake.patient_gender.value,
            "patient_phone": intake.patient_phone,
            "patient_email": intake.patient_email,
            "patient_address": intake.patient_address,
            "referring_doctor": intake.referring_doctor,
            "referring_doctor_id": (
                str(intake.referring_doctor_id)
                if intake.referring_doctor_id
                else None
            ),
            "clinical_notes": intake.clinical_notes,
            "intake_date": intake.intake_date.isoformat() if intake.intake_date else None,
            "sample_collection_date": (
                intake.sample_collection_date.isoformat()
                if intake.sample_collection_date
                else None
            ),
        },
        "lab": {
            "id": str(lab.id),
            "name": lab.name,
            "license_number": lab.license_number,
            "support_email": lab.support_email,
            "contact_phone": lab.contact_phone,
            "website": lab.website,
            "address": lab.address,
            "logo_url": lab.logo_url,
            "report_header_text": lab.report_header_text,
            "report_footer_text": lab.report_footer_text,
            "report_template_settings": lab.report_template_settings,
            "director_name": lab.director_name,
            "director_signature_url": lab.director_signature_url,
        },
        "groups": groups,
    }


def _has_full_intake_access(db: Session, user_id: uuid.UUID, lab_id: uuid.UUID) -> bool:
    membership = db.execute(
        select(LabMembership.permissions, Lab.owner_id)
        .join(Lab, Lab.id == LabMembership.lab_id)
        .where(
            LabMembership.user_id == user_id,
            LabMembership.lab_id == lab_id,
            LabMembership.status == MembershipStatus.ACTIVE,
            Lab.is_active.is_(True),
        )
    ).first()
    if not membership:
        return False
    if membership.owner_id == user_id:
        return True

    permissions = expand_lab_permissions(membership.permissions)
    permissions.discard("*")
    permissions.discard("owner")
    return "view_intakes" in permissions


def _active_reviewers(
    db: Session,
    lab_id: uuid.UUID,
    report_ids: list[uuid.UUID],
) -> dict[str, list[dict[str, str]]]:
    if not report_ids:
        return {}

    cutoff = datetime.now(timezone.utc) - timedelta(
        seconds=REVIEW_PRESENCE_TTL_SECONDS
    )
    rows = db.execute(
        select(
            ReportReviewPresence.report_id,
            User.id,
            User.full_name,
            LabMembership.permissions,
            Lab.owner_id,
        )
        .join(User, User.id == ReportReviewPresence.user_id)
        .join(
            LabMembership,
            (LabMembership.user_id == User.id)
            & (LabMembership.lab_id == ReportReviewPresence.lab_id),
        )
        .join(Lab, Lab.id == ReportReviewPresence.lab_id)
        .where(
            ReportReviewPresence.lab_id == lab_id,
            ReportReviewPresence.report_id.in_(report_ids),
            ReportReviewPresence.last_seen_at >= cutoff,
            LabMembership.status == MembershipStatus.ACTIVE,
        )
        .order_by(User.full_name)
    ).all()

    reviewers_by_report: dict[str, dict[str, str]] = {}
    for report_id, user_id, full_name, permissions, lab_owner_id in rows:
        if (
            user_id != lab_owner_id
            and "review_reports" not in expand_lab_permissions(permissions)
        ):
            continue
        reviewers_by_report.setdefault(str(report_id), {})[str(user_id)] = full_name
    return {
        report_id: [
            {"user_id": user_id, "full_name": full_name}
            for user_id, full_name in reviewers.items()
        ]
        for report_id, reviewers in reviewers_by_report.items()
    }


def _pending_report_id(
    db: Session,
    lab_id: uuid.UUID,
    intake_id: uuid.UUID,
) -> uuid.UUID | None:
    latest_version = (
        select(func.max(LabReport.version_number))
        .where(LabReport.intake_id == Intake.id)
        .correlate(Intake)
        .scalar_subquery()
    )
    return db.execute(
        select(LabReport.id)
        .join(Intake, Intake.id == LabReport.intake_id)
        .where(
            LabReport.lab_id == lab_id,
            LabReport.intake_id == intake_id,
            LabReport.version_number == latest_version,
            LabReport.status == "draft",
            Intake.lab_id == lab_id,
            Intake.is_deleted.is_(False),
            Intake.status.notin_(
                [IntakeStatusEnum.COMPLETED, IntakeStatusEnum.CANCELLED]
            ),
        )
    ).scalar_one_or_none()


def _calculate_flag(
    result_value: str,
    value_type: str,
    reference_low: Decimal | None,
    reference_high: Decimal | None,
) -> str:
    if not result_value or value_type != "numeric":
        return ""
    try:
        numeric_value = Decimal(result_value.strip())
    except InvalidOperation:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Numeric parameters must contain a valid numeric result.",
        )
    if not numeric_value.is_finite():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Numeric results must be finite values.",
        )
    if reference_low is not None and numeric_value < reference_low:
        return "Low"
    if reference_high is not None and numeric_value > reference_high:
        return "High"
    return "Normal" if reference_low is not None or reference_high is not None else ""


def _record_report_event(
    report: LabReport,
    user: User,
    action: str,
) -> None:
    report.audit_events.append(
        ReportVersionEvent(
            actor_id=user.id,
            actor_name=user.full_name,
            action=action,
            created_at=datetime.now(timezone.utc),
        )
    )


def _snapshot_report_for_review(
    tests: list[LabTest],
    report: LabReport,
) -> None:
    existing_results = {
        (result.lab_test_id, result.master_parameter_id): result
        for result in report.results
    }
    active_count = 0

    for test in tests:
        if not test.master_test or not test.master_test.parameters:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"No report parameters are configured for {test.name}.",
            )
        overrides = {
            override.master_parameter_id: override
            for override in test.parameter_overrides
        }
        for parameter in test.master_test.parameters:
            key = (test.id, parameter.id)
            override = overrides.get(parameter.id)
            is_active = not override or override.is_active
            active_count += int(is_active)
            low = (
                override.reference_low
                if override and override.reference_low is not None
                else parameter.reference_low
            )
            high = (
                override.reference_high
                if override and override.reference_high is not None
                else parameter.reference_high
            )
            result = existing_results.get(key)
            if result is None:
                result = LabReportResult(
                    report_id=report.id,
                    lab_test_id=test.id,
                    master_parameter_id=parameter.id,
                    result_value="",
                )
                report.results.append(result)
                existing_results[key] = result
            if is_active and parameter.is_required and not result.result_value.strip():
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Enter a result for {parameter.name} before review.",
                )

            unit = (
                override.unit
                if override and override.unit is not None
                else parameter.unit
            )
            reference_value = (
                override.reference_value
                if override and override.reference_value is not None
                else parameter.reference_value
            )
            result.parameter_name = parameter.name
            result.unit = unit
            result.reference_value = _reference_label(reference_value, low, high) or None
            result.reference_low = low
            result.reference_high = high
            result.show_reference = True
            result.is_active = is_active
            result.value_type = parameter.value_type
            result.is_required = parameter.is_required
            result.display_order = parameter.display_order
            result.flag = _calculate_flag(result.result_value, parameter.value_type, low, high)

    if not active_count:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Enable at least one report parameter before review.",
        )


def _ensure_intake_not_archived(intake):
    if intake.status in {
        IntakeStatusEnum.COMPLETED,
        IntakeStatusEnum.CANCELLED,
    }:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Archived history records are read-only.",
        )


@router.get("/pending-review")
def list_pending_report_reviews(
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("review_reports")),
):
    user_id = uuid.UUID(token.sub)
    lab_id = db.execute(
        select(User.default_lab_id).where(User.id == user_id)
    ).scalar_one_or_none()
    if not lab_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No active laboratory workspace is assigned.",
        )

    latest_version = (
        select(func.max(LabReport.version_number))
        .where(LabReport.intake_id == Intake.id)
        .correlate(Intake)
        .scalar_subquery()
    )
    pending_filters = (
        LabReport.lab_id == lab_id,
        LabReport.version_number == latest_version,
        LabReport.status == "draft",
        Intake.lab_id == lab_id,
        Intake.is_deleted.is_(False),
        Intake.status.notin_(
            [IntakeStatusEnum.COMPLETED, IntakeStatusEnum.CANCELLED]
        ),
    )
    pending_rows = db.execute(
        select(LabReport, Intake)
        .join(Intake, Intake.id == LabReport.intake_id)
        .where(*pending_filters)
        .order_by(LabReport.updated_at.asc(), LabReport.created_at.asc())
        .limit(limit)
        .offset(offset)
    ).all()
    total = db.execute(
        select(func.count(LabReport.id))
        .join(Intake, Intake.id == LabReport.intake_id)
        .where(*pending_filters)
    ).scalar_one()
    reviewers = _active_reviewers(
        db,
        lab_id,
        [report.id for report, _ in pending_rows],
    )

    return {
        "items": [
            {
                "report_id": str(report.id),
                "intake_id": str(intake.id),
                "accession_number": intake.accession_number,
                "patient_name": intake.patient_name,
                "patient_age": intake.patient_age,
                "patient_gender": intake.patient_gender.value,
                "pending_since": (
                    report.updated_at or report.created_at
                ).isoformat(),
                "reviewers": reviewers.get(str(report.id), []),
            }
            for report, intake in pending_rows
        ],
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@router.post("/{intake_id}/review-presence")
def heartbeat_report_review_presence(
    intake_id: uuid.UUID,
    payload: ReportReviewPresenceInput,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("review_reports")),
):
    user_id = uuid.UUID(token.sub)
    lab_id = db.execute(
        select(User.default_lab_id).where(User.id == user_id)
    ).scalar_one_or_none()
    if not lab_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No active laboratory workspace is assigned.",
        )

    report_id = _pending_report_id(db, lab_id, intake_id)
    if not report_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pending report not found.",
        )

    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(seconds=REVIEW_PRESENCE_TTL_SECONDS)
    db.execute(
        delete(ReportReviewPresence).where(
            ReportReviewPresence.lab_id == lab_id,
            ReportReviewPresence.last_seen_at < cutoff,
        )
    )
    values = {
        "id": uuid.uuid4(),
        "lab_id": lab_id,
        "report_id": report_id,
        "user_id": user_id,
        "session_id": payload.session_id,
        "last_seen_at": now,
    }
    dialect = db.get_bind().dialect.name
    if dialect == "postgresql":
        statement = (
            postgresql_insert(ReportReviewPresence)
            .values(**values)
            .on_conflict_do_update(
                constraint="uq_report_review_presence_session",
                set_={"last_seen_at": now},
            )
        )
    elif dialect == "sqlite":
        statement = (
            sqlite_insert(ReportReviewPresence)
            .values(**values)
            .on_conflict_do_update(
                index_elements=["report_id", "user_id", "session_id"],
                set_={"last_seen_at": now},
            )
        )
    else:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Live reviewer presence is unavailable for this database.",
        )
    db.execute(statement)
    db.commit()
    return {
        "reviewers": _active_reviewers(db, lab_id, [report_id]).get(
            str(report_id),
            [],
        )
    }


@router.delete(
    "/{intake_id}/review-presence/{session_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def clear_report_review_presence(
    intake_id: uuid.UUID,
    session_id: uuid.UUID,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("review_reports")),
):
    user_id = uuid.UUID(token.sub)
    lab_id = db.execute(
        select(User.default_lab_id).where(User.id == user_id)
    ).scalar_one_or_none()
    if not lab_id:
        return None

    report_ids = select(LabReport.id).where(
        LabReport.lab_id == lab_id,
        LabReport.intake_id == intake_id,
    )
    db.execute(
        delete(ReportReviewPresence).where(
            ReportReviewPresence.lab_id == lab_id,
            ReportReviewPresence.report_id.in_(report_ids),
            ReportReviewPresence.user_id == user_id,
            ReportReviewPresence.session_id == session_id,
        )
    )
    db.commit()
    return None


@router.get("/{intake_id}")
def get_report(
    intake_id: uuid.UUID,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("view_reports")),
):
    user_id = uuid.UUID(token.sub)
    _, lab, intake, tests, report = _get_report_context(
        intake_id,
        user_id,
        db,
    )
    if not _has_full_intake_access(db, user_id, lab.id):
        if (
            not report
            or report.status != "draft"
            or intake.status
            in {IntakeStatusEnum.COMPLETED, IntakeStatusEnum.CANCELLED}
        ):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Pending report not found.",
            )
    if intake.status == IntakeStatusEnum.CANCELLED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A cancelled intake cannot be edited as a report.",
        )
    return _serialize_report(lab, intake, tests, report)


@router.put("/{intake_id}")
def save_report_draft(
    intake_id: uuid.UUID,
    payload: ReportDraftUpdate,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("manage_intakes")),
):
    user, lab, intake, tests, report = _get_report_context(
        intake_id,
        uuid.UUID(token.sub),
        db,
        lock_report=True,
    )
    _ensure_intake_not_archived(intake)
    created_new_report = report is None
    if report and report.status != "draft":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only draft reports can be edited. Create an amendment for a released report.",
        )

    parameter_context = {}
    for test in tests:
        if not test.master_test:
            continue
        overrides = {
            override.master_parameter_id: override
            for override in test.parameter_overrides
        }
        for parameter in test.master_test.parameters:
            override = overrides.get(parameter.id)
            if override and not override.is_active:
                continue
            low = (
                override.reference_low
                if override and override.reference_low is not None
                else parameter.reference_low
            )
            high = (
                override.reference_high
                if override and override.reference_high is not None
                else parameter.reference_high
            )
            parameter_context[(test.id, parameter.id)] = (
                test,
                parameter,
                override,
                low,
                high,
            )

    submitted_results = {
        (result.lab_test_id, result.parameter_id): result.result_value
        for result in payload.results
    }
    if any(key not in parameter_context for key in submitted_results):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="One or more result fields do not belong to this order.",
        )

    if report is None:
        report = LabReport(
            lab_id=lab.id,
            intake_id=intake.id,
            version_number=1,
            status="draft",
            created_by_id=user.id,
            updated_by_id=user.id,
        )
        db.add(report)
        db.flush()
        _record_report_event(report, user, "created")

    existing_results = {
        (result.lab_test_id, result.master_parameter_id): result
        for result in report.results
    }
    for key, (test, parameter, override, low, high) in parameter_context.items():
        existing_result = existing_results.get(key)
        result_value = submitted_results.get(
            key,
            existing_result.result_value if existing_result else "",
        )
        unit = (
            override.unit
            if override and override.unit is not None
            else parameter.unit
        )
        reference_value = (
            override.reference_value
            if override and override.reference_value is not None
            else parameter.reference_value
        )
        result = existing_result
        if result is None:
            result = LabReportResult(
                report_id=report.id,
                lab_test_id=test.id,
                master_parameter_id=parameter.id,
            )
            db.add(result)

        result.parameter_name = parameter.name
        result.unit = unit
        result.reference_value = _reference_label(reference_value, low, high) or None
        result.reference_low = low
        result.reference_high = high
        result.show_reference = True
        result.is_active = True
        result.value_type = parameter.value_type
        result.is_required = parameter.is_required
        result.display_order = parameter.display_order
        result.result_value = result_value
        result.flag = _calculate_flag(result_value, parameter.value_type, low, high)

    report.clinical_notes = payload.clinical_notes
    report.updated_by_id = user.id
    if not created_new_report:
        _record_report_event(report, user, "draft_updated")
    try:
        db.commit()
        db.refresh(report)
    except SQLAlchemyError as error:
        db.rollback()
        logger.exception("Failed to save report draft for intake %s", intake.id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to save the report draft.",
        ) from error

    _, lab, intake, tests, report = _get_report_context(intake_id, user.id, db)
    return _serialize_report(lab, intake, tests, report)


def review_report(
    intake_id: uuid.UUID,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("review_reports")),
):
    user_id = uuid.UUID(token.sub)
    user, lab, intake, tests, report = _get_report_context(
        intake_id,
        user_id,
        db,
        lock_report=True,
    )
    _ensure_intake_not_archived(intake)
    if not report:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Save a report draft before submitting it for review.",
        )
    if not _has_full_intake_access(db, user_id, lab.id) and report.status != "draft":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pending report not found.",
        )
    if intake.status == IntakeStatusEnum.CANCELLED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A cancelled intake cannot be submitted for report review.",
        )
    if report.status == "reviewed":
        return _serialize_report(lab, intake, tests, report)
    if report.status != "draft":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only a draft report can be submitted for review.",
        )

    _snapshot_report_for_review(tests, report)
    report.status = "reviewed"
    report.reviewed_by_id = user.id
    report.reviewed_at = datetime.now(timezone.utc)
    report.updated_by_id = user.id
    if not report.amended_from_id:
        transition_specimen(
            db,
            intake,
            user,
            IntakeStatusEnum.VERIFICATION,
            "report_submitted_for_verification",
        )
    _record_report_event(report, user, "reviewed")
    db.execute(
        delete(ReportReviewPresence).where(
            ReportReviewPresence.lab_id == lab.id,
            ReportReviewPresence.report_id == report.id,
        )
    )
    try:
        db.commit()
        db.refresh(report)
    except SQLAlchemyError as error:
        db.rollback()
        logger.exception("Failed to submit report for review for intake %s", intake.id)
        raise HTTPException(status_code=500, detail="Unable to submit the report for review.") from error

    _, lab, intake, tests, report = _get_report_context(intake_id, user.id, db)
    return _serialize_report(lab, intake, tests, report)


@router.post("/{intake_id}/approve")
def approve_report(
    intake_id: uuid.UUID,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("approve_reports")),
):
    user, lab, intake, tests, report = _get_report_context(
        intake_id,
        uuid.UUID(token.sub),
        db,
        lock_report=True,
    )
    _ensure_intake_not_archived(intake)
    if not report or report.status != "reviewed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only a reviewed report can be approved.",
        )
    if intake.status == IntakeStatusEnum.CANCELLED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A cancelled intake cannot be approved.",
        )
    active_results = [result for result in report.results if result.is_active]
    if not active_results:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Enable at least one report parameter before approval.",
        )
    for result in active_results:
        if result.is_required and not result.result_value.strip():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Enter a result for {result.parameter_name} before approval.",
            )
    report.status = "approved"
    report.approved_by_id = user.id
    report.approved_at = datetime.now(timezone.utc)
    report.updated_by_id = user.id
    if not report.amended_from_id:
        transition_specimen(
            db,
            intake,
            user,
            IntakeStatusEnum.READY,
            "report_approved",
        )
    _record_report_event(report, user, "approved")
    try:
        db.commit()
        db.refresh(report)
    except SQLAlchemyError as error:
        db.rollback()
        logger.exception("Failed to approve report for intake %s", intake.id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to approve the report.",
        ) from error

    _, lab, intake, tests, report = _get_report_context(intake_id, user.id, db)
    return _serialize_report(lab, intake, tests, report)


@router.post("/{intake_id}/release")
def release_report(
    intake_id: uuid.UUID,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("release_reports")),
):
    user, lab, intake, tests, report = _get_report_context(
        intake_id,
        uuid.UUID(token.sub),
        db,
        lock_report=True,
    )
    _ensure_intake_not_archived(intake)
    if not report or report.status != "approved":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only an approved report can be released.",
        )
    if intake.status == IntakeStatusEnum.CANCELLED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A cancelled intake cannot have its report released.",
        )
    report.status = "released"
    report.released_by_id = user.id
    report.released_at = datetime.now(timezone.utc)
    report.updated_by_id = user.id
    intake.report_released_at = report.released_at
    _record_report_event(report, user, "released")
    if report.amended_from_id:
        record_specimen_event(
            db,
            intake,
            user,
            "amended_report_released",
            intake.status,
            intake.status,
            occurred_at=report.released_at,
        )
    else:
        record_specimen_event(
            db,
            intake,
            user,
            "report_released",
            intake.status,
            intake.status,
            occurred_at=report.released_at,
        )
    if not report.amended_from_id and intake.balance_due <= 0:
        transition_specimen(
            db,
            intake,
            user,
            IntakeStatusEnum.COMPLETED,
            "report_released_and_balance_settled",
            occurred_at=report.released_at,
        )
    elif (
        not report.amended_from_id
        and intake.status != IntakeStatusEnum.READY
    ):
        transition_specimen(
            db,
            intake,
            user,
            IntakeStatusEnum.READY,
            "report_released_balance_pending",
            occurred_at=report.released_at,
        )
    db.query(ReportShare).filter(
        ReportShare.intake_id == intake.id,
        ReportShare.report_id != report.id,
        ReportShare.revoked_at.is_(None),
    ).update(
        {"revoked_at": report.released_at},
        synchronize_session=False,
    )
    try:
        db.commit()
        db.refresh(report)
    except SQLAlchemyError as error:
        db.rollback()
        logger.exception("Failed to release report for intake %s", intake.id)
        raise HTTPException(status_code=500, detail="Unable to release the report.") from error

    _, lab, intake, tests, report = _get_report_context(intake_id, user.id, db)
    return _serialize_report(lab, intake, tests, report)


@router.post("/{intake_id}/amendment", status_code=status.HTTP_201_CREATED)
def create_report_amendment(
    intake_id: uuid.UUID,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("manage_intakes")),
):
    user, lab, intake, tests, report = _get_report_context(
        intake_id,
        uuid.UUID(token.sub),
        db,
        lock_report=True,
    )
    _ensure_intake_not_archived(intake)
    if not report or report.status != "released":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An amendment can only be created from a released report.",
        )

    amended = LabReport(
        lab_id=lab.id,
        intake_id=intake.id,
        version_number=report.version_number + 1,
        amended_from_id=report.id,
        status="draft",
        clinical_notes=report.clinical_notes,
        created_by_id=user.id,
        updated_by_id=user.id,
    )
    for old_result in report.results:
        amended.results.append(
            LabReportResult(
                lab_test_id=old_result.lab_test_id,
                master_parameter_id=old_result.master_parameter_id,
                parameter_name=old_result.parameter_name,
                unit=old_result.unit,
                reference_value=old_result.reference_value,
                reference_low=old_result.reference_low,
                reference_high=old_result.reference_high,
                show_reference=old_result.show_reference,
                is_active=old_result.is_active,
                value_type=old_result.value_type,
                result_value=old_result.result_value,
                flag=old_result.flag,
                is_required=old_result.is_required,
                display_order=old_result.display_order,
            )
        )
    db.add(amended)
    db.flush()
    _record_report_event(amended, user, "amended")
    try:
        db.commit()
        db.refresh(amended)
    except SQLAlchemyError as error:
        db.rollback()
        logger.exception("Failed to create report amendment for intake %s", intake.id)
        raise HTTPException(status_code=500, detail="Unable to create the report amendment.") from error

    _, lab, intake, tests, amended = _get_report_context(intake_id, user.id, db)
    return _serialize_report(lab, intake, tests, amended)


@router.post(
    "/{intake_id}/share",
    response_model=CreateReportShareResponse,
    status_code=status.HTTP_201_CREATED,
)
@limiter.limit("5/hour")
def create_report_share(
    request: Request,
    intake_id: uuid.UUID,
    payload: CreateReportShare,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("share_reports")),
):
    user, lab, intake, _, report = _get_report_context(
        intake_id,
        uuid.UUID(token.sub),
        db,
        lock_report=True,
    )
    if not report or report.status != "released":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only a released report can be shared.",
        )
    if not payload.patient_consent_confirmed:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Confirm that the patient has authorized this report share.",
        )

    doctor = None
    if payload.recipient_type.value == "patient":
        recipient_email = (
            payload.recipient_email or intake.patient_email or ""
        ).strip().lower()
        recipient_name = intake.patient_name
        recipient_phone = intake.patient_phone
        if not recipient_email:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Add and verify the patient's email on the intake before sharing.",
            )
        purpose = "patient"
    else:
        if not payload.doctor_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Select a referring doctor to share this report.",
            )
        doctor = db.execute(
            select(Doctor).where(
                Doctor.id == payload.doctor_id,
                Doctor.lab_id == lab.id,
                Doctor.is_active.is_(True),
            )
        ).scalar_one_or_none()
        if not doctor or not doctor.email:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="The selected doctor needs an active directory record and email address.",
            )
        recipient_email = doctor.email.strip().lower()
        recipient_name = doctor.name
        recipient_phone = doctor.phone
        purpose = "doctor_review"

    access_token = secrets.token_urlsafe(32)
    access_code = f"{secrets.randbelow(1_000_000):06d}"
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(hours=SHARE_TTL_HOURS)
    share = ReportShare(
        report_id=report.id,
        intake_id=intake.id,
        lab_id=lab.id,
        doctor_id=doctor.id if doctor else None,
        created_by_id=user.id,
        consented_by_id=user.id,
        recipient_type=payload.recipient_type.value,
        recipient_email=recipient_email,
        recipient_name=recipient_name,
        purpose=purpose,
        token_hash=_secret_hash(access_token),
        otp_hash=_secret_hash(access_code),
        otp_attempts=0,
        expires_at=expires_at,
        consented_at=now,
        consent_version="report-share-v1",
    )
    db.add(share)
    try:
        db.commit()
        db.refresh(share)
    except SQLAlchemyError as error:
        db.rollback()
        logger.exception("Could not create report share for intake %s", intake.id)
        raise HTTPException(status_code=500, detail="Could not create the secure report link.") from error

    secure_url = f"{settings.FRONTEND_URL.rstrip('/')}/shared-report#{access_token}"
    try:
        anyio.from_thread.run(
            send_report_share_email,
            recipient_email,
            recipient_name,
            lab.name,
            access_code,
            secure_url,
            SHARE_TTL_HOURS,
        )
    except RuntimeError as error:
        share.revoked_at = datetime.now(timezone.utc)
        try:
            db.commit()
        except SQLAlchemyError:
            db.rollback()
            logger.exception("Could not revoke an undelivered report share.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The secure email could not be delivered. The report link was revoked.",
        ) from error

    whatsapp_message = (
        f"{lab.name} shared a secure report with you. Open this protected link: "
        f"{secure_url} The access code was sent to your email separately. "
        "Do not forward the link or code."
    )
    return CreateReportShareResponse(
        message="Secure report link created. The access code was sent to the recipient's email.",
        secure_url=secure_url,
        recipient_email=recipient_email,
        recipient_phone=recipient_phone,
        expires_at=expires_at,
        whatsapp_message=whatsapp_message,
    )


@router.get("/{intake_id}/shares", response_model=list[ReportShareSummary])
def list_report_shares(
    intake_id: uuid.UUID,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("share_reports")),
):
    _, lab, intake, _, report = _get_report_context(
        intake_id,
        uuid.UUID(token.sub),
        db,
    )
    if not report:
        return []
    shares = db.execute(
        select(ReportShare)
        .where(
            ReportShare.lab_id == lab.id,
            ReportShare.intake_id == intake.id,
        )
        .order_by(ReportShare.created_at.desc())
    ).scalars().all()
    summaries = []
    for share in shares:
        notes = db.execute(
            select(ReportReviewNote)
            .where(ReportReviewNote.share_id == share.id)
            .order_by(ReportReviewNote.created_at.desc())
        ).scalars().all()
        summaries.append(
            {
                "id": share.id,
                "recipient_type": share.recipient_type,
                "recipient_name": share.recipient_name,
                "recipient_email": share.recipient_email,
                "purpose": share.purpose,
                "created_at": share.created_at,
                "expires_at": share.expires_at,
                "accessed_at": share.accessed_at,
                "revoked_at": share.revoked_at,
                "review_notes": notes,
            }
        )
    return summaries


@router.post("/{intake_id}/shares/{share_id}/revoke", status_code=status.HTTP_204_NO_CONTENT)
def revoke_report_share(
    intake_id: uuid.UUID,
    share_id: uuid.UUID,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("share_reports")),
):
    _, lab, intake, _, report = _get_report_context(
        intake_id,
        uuid.UUID(token.sub),
        db,
    )
    if not report:
        raise HTTPException(status_code=404, detail="Report not found.")
    share = db.execute(
        select(ReportShare).where(
            ReportShare.id == share_id,
            ReportShare.intake_id == intake.id,
            ReportShare.lab_id == lab.id,
        )
    ).scalar_one_or_none()
    if not share:
        raise HTTPException(status_code=404, detail="Report share not found.")
    if not share.revoked_at:
        share.revoked_at = datetime.now(timezone.utc)
        try:
            db.commit()
        except SQLAlchemyError as error:
            db.rollback()
            logger.exception("Could not revoke report share %s", share.id)
            raise HTTPException(status_code=500, detail="Could not revoke the report link.") from error
    return None


@router.post("/share-access/verify", response_model=ReportShareAccessToken)
@limiter.limit("5/minute")
def verify_report_share(
    request: Request,
    payload: VerifyReportShare,
    db: Session = Depends(get_db),
):
    share = db.execute(
        select(ReportShare)
        .where(ReportShare.token_hash == _secret_hash(payload.token))
        .with_for_update()
    ).scalar_one_or_none()
    now = datetime.now(timezone.utc)
    if (
        not share
        or share.revoked_at
        or share.otp_consumed_at
        or _utc_datetime(share.expires_at) <= now
        or share.otp_attempts >= SHARE_OTP_ATTEMPT_LIMIT
    ):
        raise HTTPException(status_code=400, detail="This link or verification code is invalid or expired.")

    if not hmac.compare_digest(_secret_hash(payload.code), share.otp_hash):
        share.otp_attempts += 1
        if share.otp_attempts >= SHARE_OTP_ATTEMPT_LIMIT:
            share.revoked_at = now
        db.commit()
        raise HTTPException(status_code=400, detail="This link or verification code is invalid or expired.")

    report, _, _, _ = _report_from_share(db, share)
    if report.status != "released":
        raise HTTPException(status_code=410, detail="This report is no longer available.")
    share.otp_consumed_at = now
    share.accessed_at = now
    db.commit()
    token_expires = now + timedelta(minutes=SHARE_TOKEN_TTL_MINUTES)
    access_jwt = jwt.encode(
        {
            "sub": str(share.id),
            "scope": "report_share",
            "purpose": share.purpose,
            "exp": token_expires,
            "iat": now,
        },
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )
    return ReportShareAccessToken(
        access_token=access_jwt,
        expires_in_minutes=SHARE_TOKEN_TTL_MINUTES,
        purpose=share.purpose,
    )


@router.get("/share-access/report")
def get_shared_report(
    request: Request,
    db: Session = Depends(get_db),
):
    authorization = request.headers.get("Authorization", "")
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Report access session is required.")
    share = _decode_share_access_token(authorization[7:], db)
    report, lab, intake, tests = _report_from_share(db, share)
    return _serialize_report(lab, intake, tests, report)


@router.post("/share-access/review", status_code=status.HTTP_201_CREATED)
@limiter.limit("5/hour")
def submit_doctor_review(
    request: Request,
    payload: SubmitReportReview,
    db: Session = Depends(get_db),
):
    authorization = request.headers.get("Authorization", "")
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Report access session is required.")
    share = _decode_share_access_token(authorization[7:], db)
    if share.purpose != "doctor_review":
        raise HTTPException(status_code=403, detail="This report link does not allow doctor review.")
    note = ReportReviewNote(
        share_id=share.id,
        message=payload.message.strip(),
    )
    db.add(note)
    try:
        db.commit()
    except SQLAlchemyError as error:
        db.rollback()
        logger.exception("Could not save an external doctor review.")
        raise HTTPException(status_code=500, detail="Could not submit the review.") from error
    return {"message": "Your review was sent to the laboratory."}


router.add_api_route("/{intake_id}/review", review_report, methods=["POST"])


@PORTAL_ROUTER.post("/request-code", response_model=PatientPortalLoginResponse)
@limiter.limit("3/hour")
async def request_patient_portal_code(
    request: Request,
    payload: PatientPortalLoginRequest,
    db: Session = Depends(get_db),
):
    email = str(payload.email).strip().lower()
    now = datetime.now(timezone.utc)
    generic_response = PatientPortalLoginResponse(
        message=(
            "If you have a released report registered to this email, a sign-in code "
            "has been sent. If it does not arrive, check your spam folder and confirm "
            "the email address on the report with your laboratory."
        )
    )
    has_reports = db.execute(
        select(LabReport.id)
        .join(Intake, Intake.id == LabReport.intake_id)
        .where(
            func.lower(Intake.patient_email) == email,
            Intake.is_deleted.is_(False),
            LabReport.status == "released",
            LabReport.version_number
            == select(func.max(LabReport.version_number))
            .where(
                LabReport.intake_id == Intake.id,
                LabReport.status == "released",
            )
            .correlate(Intake)
            .scalar_subquery(),
        )
        .limit(1)
    ).scalar_one_or_none()
    if not has_reports:
        return generic_response

    recent_requests = db.execute(
        select(func.count(PatientPortalChallenge.id)).where(
            PatientPortalChallenge.email == email,
            PatientPortalChallenge.created_at >= now - timedelta(hours=1),
        )
    ).scalar_one()
    if recent_requests >= 3:
        return generic_response

    active_challenges = db.execute(
        select(PatientPortalChallenge).where(
            PatientPortalChallenge.email == email,
            PatientPortalChallenge.consumed_at.is_(None),
        )
    ).scalars().all()
    for challenge in active_challenges:
        challenge.consumed_at = now

    code = f"{secrets.randbelow(1_000_000):06d}"
    challenge = PatientPortalChallenge(
        email=email,
        otp_hash=_secret_hash(code),
        otp_attempts=0,
        expires_at=now + timedelta(minutes=PATIENT_PORTAL_OTP_TTL_MINUTES),
    )
    db.add(challenge)
    try:
        db.commit()
        await send_patient_portal_otp(email, code, PATIENT_PORTAL_OTP_TTL_MINUTES)
    except RuntimeError as error:
        challenge.consumed_at = datetime.now(timezone.utc)
        try:
            db.commit()
        except SQLAlchemyError:
            db.rollback()
            logger.exception("Could not invalidate an undelivered patient portal code.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Secure email delivery is unavailable. Please try again later.",
        ) from error
    except SQLAlchemyError as error:
        db.rollback()
        logger.exception("Could not create a patient portal challenge.")
        raise HTTPException(status_code=500, detail="Could not request a sign-in code.") from error

    return generic_response


@PORTAL_ROUTER.post("/verify-code", response_model=PatientPortalSession)
@limiter.limit("5/minute")
def verify_patient_portal_code(
    request: Request,
    payload: PatientPortalLoginVerify,
    db: Session = Depends(get_db),
):
    email = str(payload.email).strip().lower()
    now = datetime.now(timezone.utc)
    challenge = db.execute(
        select(PatientPortalChallenge)
        .where(
            PatientPortalChallenge.email == email,
            PatientPortalChallenge.consumed_at.is_(None),
        )
        .with_for_update()
        .order_by(PatientPortalChallenge.created_at.desc())
    ).scalars().first()
    if (
        not challenge
        or challenge.otp_attempts >= PATIENT_PORTAL_OTP_ATTEMPT_LIMIT
        or _utc_datetime(challenge.expires_at) <= now
    ):
        raise HTTPException(status_code=400, detail="The code is invalid or expired. Request a new code.")
    if not hmac.compare_digest(_secret_hash(payload.code), challenge.otp_hash):
        challenge.otp_attempts += 1
        if challenge.otp_attempts >= PATIENT_PORTAL_OTP_ATTEMPT_LIMIT:
            challenge.consumed_at = now
        db.commit()
        raise HTTPException(status_code=400, detail="The code is invalid or expired. Request a new code.")

    has_reports = db.execute(
        select(LabReport.id)
        .join(Intake, Intake.id == LabReport.intake_id)
        .where(
            func.lower(Intake.patient_email) == email,
            Intake.is_deleted.is_(False),
            LabReport.status == "released",
            LabReport.version_number
            == select(func.max(LabReport.version_number))
            .where(
                LabReport.intake_id == Intake.id,
                LabReport.status == "released",
            )
            .correlate(Intake)
            .scalar_subquery(),
        )
        .limit(1)
    ).scalar_one_or_none()
    challenge.consumed_at = now
    if not has_reports:
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The code is invalid or expired. Request a new code.",
        )

    expires_at = now + timedelta(minutes=PATIENT_PORTAL_SESSION_TTL_MINUTES)
    portal_session = PatientPortalAccessSession(email=email, expires_at=expires_at)
    db.add(portal_session)
    db.commit()
    portal_token = jwt.encode(
        {
            "sub": email,
            "scope": "patient_portal",
            "jti": str(portal_session.id),
            "exp": expires_at,
            "iat": now,
        },
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )
    return PatientPortalSession(
        access_token=portal_token,
        expires_in_minutes=PATIENT_PORTAL_SESSION_TTL_MINUTES,
    )


def _patient_portal_email(
    request: Request,
    db: Session,
) -> tuple[str, PatientPortalAccessSession]:
    authorization = request.headers.get("Authorization", "")
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Patient portal sign-in is required.")
    try:
        payload = jwt.decode(
            authorization[7:],
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM],
            options={"require": ["exp", "sub", "scope", "jti"]},
        )
        email = str(payload["sub"]).lower()
        if payload.get("scope") != "patient_portal" or "@" not in email:
            raise jwt.InvalidTokenError("Invalid patient portal scope")
        session_id = uuid.UUID(payload["jti"])
    except (jwt.PyJWTError, ValueError, KeyError) as error:
        raise HTTPException(
            status_code=401,
            detail="Patient portal session expired. Sign in again.",
        ) from error
    portal_session = db.get(PatientPortalAccessSession, session_id)
    if (
        not portal_session
        or portal_session.email != email
        or portal_session.revoked_at
        or _utc_datetime(portal_session.expires_at) <= datetime.now(timezone.utc)
    ):
        raise HTTPException(status_code=401, detail="Patient portal session expired. Sign in again.")
    return email, portal_session


@PORTAL_ROUTER.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def revoke_patient_portal_session(
    request: Request,
    db: Session = Depends(get_db),
):
    _, portal_session = _patient_portal_email(request, db)
    portal_session.revoked_at = datetime.now(timezone.utc)
    db.commit()
    return None


@PORTAL_ROUTER.get("/reports")
def list_patient_reports(
    request: Request,
    db: Session = Depends(get_db),
):
    email, _ = _patient_portal_email(request, db)
    report_rows = db.execute(
        select(LabReport, Intake, Lab)
        .join(Intake, Intake.id == LabReport.intake_id)
        .join(Lab, Lab.id == LabReport.lab_id)
        .options(
            selectinload(LabReport.results),
            selectinload(LabReport.released_by),
            selectinload(LabReport.reviewed_by),
            selectinload(LabReport.approved_by),
            selectinload(LabReport.audit_events),
        )
        .where(
            func.lower(Intake.patient_email) == email,
            Intake.is_deleted.is_(False),
            LabReport.status == "released",
            LabReport.version_number
            == select(func.max(LabReport.version_number))
            .where(
                LabReport.intake_id == Intake.id,
                LabReport.status == "released",
            )
            .correlate(Intake)
            .scalar_subquery(),
        )
        .order_by(LabReport.released_at.desc())
    ).all()

    reports = []
    for report, intake, lab in report_rows:
        try:
            test_ids = [uuid.UUID(str(test_id)) for test_id in (intake.test_ids or [])]
        except (TypeError, ValueError, AttributeError) as error:
            logger.exception("Invalid test IDs on patient portal report %s", report.id)
            raise HTTPException(status_code=409, detail="A report in your history cannot be displayed.") from error
        tests = db.execute(
            select(LabTest)
            .options(
                selectinload(LabTest.master_test).selectinload(MasterCatalogTest.parameters),
                selectinload(LabTest.parameter_overrides),
            )
            .where(LabTest.lab_id == lab.id, LabTest.id.in_(test_ids))
        ).scalars().all()
        tests_by_id = {test.id: test for test in tests}
        if len(tests_by_id) != len(test_ids):
            raise HTTPException(status_code=409, detail="A report in your history cannot be displayed.")
        reports.append(
            _serialize_report(
                lab,
                intake,
                [tests_by_id[test_id] for test_id in test_ids],
                report,
            )
        )

    parameter_history = {}
    flagged_result_count = 0
    for report in reports:
        for group in report["groups"]:
            for parameter in group["parameters"]:
                if not parameter["result_value"].strip():
                    continue
                if parameter["flag"] in {"High", "Low"}:
                    flagged_result_count += 1
                history_key = (
                    f"{report['lab']['name']}:{group['code']}:"
                    f"{group['name']}:{parameter['name']}"
                )
                parameter_history.setdefault(history_key, []).append(
                    {
                        "reported_at": report["approved_at"],
                        "value": parameter["result_value"],
                        "unit": parameter["unit"],
                        "flag": parameter["flag"],
                    }
                )

    trends = [
        {
            "test_and_parameter": key,
            "observations": list(reversed(values)),
        }
        for key, values in parameter_history.items()
        if len(values) > 1 and len({value["unit"] for value in values}) == 1
    ]
    return {
        "reports": reports,
        "analytics": {
            "report_count": len(reports),
            "flagged_result_count": flagged_result_count,
            "parameter_trends": trends,
            "notice": (
                "Trends describe recorded results only and are not a diagnosis. "
                "Discuss results and health decisions with your doctor."
            ),
        },
    }


@router.get("/verify/{report_id}/{version}", response_model=ReportVerificationResponse)
def verify_released_report(
    report_id: uuid.UUID,
    version: int,
    signature: str = Query(..., min_length=64, max_length=64, pattern=r"^[a-f0-9]{64}$"),
    db: Session = Depends(get_db),
):
    report = db.execute(
        select(LabReport)
        .options(selectinload(LabReport.results), selectinload(LabReport.lab))
        .options(selectinload(LabReport.intake))
        .where(
            LabReport.id == report_id,
            LabReport.version_number == version,
            LabReport.status == "released",
            LabReport.released_at.is_not(None),
        )
    ).scalar_one_or_none()
    if not report or not hmac.compare_digest(
        _report_verification_signature(report),
        signature,
    ):
        return ReportVerificationResponse(valid=False)
    return ReportVerificationResponse(
        valid=True,
        lab_name=report.lab.name,
        version_number=report.version_number,
        released_at=_utc_datetime(report.released_at),
    )
