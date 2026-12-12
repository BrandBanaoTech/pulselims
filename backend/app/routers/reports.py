import logging
import uuid
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from ..api.deps import require_lab_permission
from ..core.database import get_db
from ..models.intake import Intake
from ..models.lab import Lab, LabTest
from ..models.report import LabReport, LabReportResult
from ..models.testdictionary import MasterCatalogParameter, MasterCatalogTest
from ..models.user import User
from ..schemas.auth import TokenPayload
from ..schemas.report import ReportDraftUpdate


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/reports", tags=["Reports"])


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


def _get_report_context(
    intake_id: uuid.UUID,
    user_uuid: uuid.UUID,
    db: Session,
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

    intake = db.execute(
        select(Intake).where(
            Intake.id == intake_id,
            Intake.lab_id == lab.id,
            Intake.is_deleted.is_(False),
        )
    ).scalar_one_or_none()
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

    report = db.execute(
        select(LabReport)
        .options(selectinload(LabReport.results), selectinload(LabReport.approved_by))
        .where(LabReport.lab_id == lab.id, LabReport.intake_id == intake.id)
    ).scalar_one_or_none()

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
                if report and report.status == "approved" and saved:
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
        "clinical_notes": report.clinical_notes if report else "",
        "created_at": report.created_at.isoformat() if report and report.created_at else None,
        "updated_at": report.updated_at.isoformat() if report and report.updated_at else None,
        "approved_at": report.approved_at.isoformat() if report and report.approved_at else None,
        "approved_by": report.approved_by.full_name if report and report.approved_by else None,
        "intake": {
            "id": str(intake.id),
            "accession_number": intake.accession_number,
            "patient_name": intake.patient_name,
            "patient_age": intake.patient_age,
            "patient_gender": intake.patient_gender.value,
            "patient_phone": intake.patient_phone,
            "patient_address": intake.patient_address,
            "referring_doctor": intake.referring_doctor,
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


@router.get("/{intake_id}")
def get_report(
    intake_id: uuid.UUID,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("view_intakes")),
):
    _, lab, intake, tests, report = _get_report_context(
        intake_id,
        uuid.UUID(token.sub),
        db,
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
    )
    if report and report.status == "approved":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Approved reports are locked. Use an amendment workflow to make changes.",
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
            status="draft",
            created_by_id=user.id,
        )
        db.add(report)
        db.flush()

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


@router.post("/{intake_id}/approve")
def approve_report(
    intake_id: uuid.UUID,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("manage_intakes")),
):
    user, lab, intake, tests, report = _get_report_context(
        intake_id,
        uuid.UUID(token.sub),
        db,
    )
    if not report:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Save a report draft before approving it.",
        )
    if report.status == "approved":
        return _serialize_report(lab, intake, tests, report)

    saved_results = {
        (result.lab_test_id, result.master_parameter_id): result
        for result in report.results
    }
    parameter_context = {}
    active_parameters = {}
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
            override = overrides.get(parameter.id)
            key = (test.id, parameter.id)
            parameter_context[key] = (parameter, override)
            if not override or override.is_active:
                active_parameters[key] = (parameter, override)

    if not active_parameters:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Enable at least one report parameter before approval.",
        )

    for (lab_test_id, parameter_id), (parameter, _) in active_parameters.items():
        result = saved_results.get((lab_test_id, parameter_id))
        if parameter.is_required and (not result or not result.result_value.strip()):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Enter a result for {parameter.name} before approval.",
            )

    for (lab_test_id, parameter_id), (parameter, override) in parameter_context.items():
        key = (lab_test_id, parameter_id)
        result = saved_results.get(key)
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
        if result is None:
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
            result = LabReportResult(
                report_id=report.id,
                lab_test_id=lab_test_id,
                master_parameter_id=parameter_id,
                parameter_name=parameter.name,
                unit=unit,
                reference_value=_reference_label(reference_value, low, high) or None,
                reference_low=low,
                reference_high=high,
                show_reference=True,
                is_active=key in active_parameters,
                value_type=parameter.value_type,
                result_value="",
                flag="",
                is_required=parameter.is_required,
                display_order=parameter.display_order,
            )
            db.add(result)
        result.is_active = key in active_parameters
        result.show_reference = True

    report.status = "approved"
    report.approved_by_id = user.id
    report.approved_at = datetime.now(timezone.utc)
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
