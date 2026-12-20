import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from ..api.deps import require_lab_permission
from ..core.database import get_db
from ..core.rate_limit import limiter
from ..models.doctor import Doctor
from ..models.intake import Intake
from ..models.lab import Lab
from ..models.user import User
from ..schemas.auth import TokenPayload
from ..schemas.doctor import DoctorCreate, DoctorResponse, DoctorUpdate

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/doctors", tags=["Doctors"])
MAX_DOCTORS_PER_LAB = 500


def _lab_id(db: Session, token: TokenPayload) -> uuid.UUID:
    try:
        user_id = uuid.UUID(token.sub)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail="Invalid token format.") from exc
    lab_id = db.execute(
        select(User.default_lab_id).where(User.id == user_id, User.is_active.is_(True))
    ).scalar_one_or_none()
    if lab_id is None:
        raise HTTPException(status_code=403, detail="No active laboratory workspace is assigned.")
    return lab_id


@router.get("", response_model=list[DoctorResponse])
def list_doctors(
    include_inactive: bool = False,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("view_doctors")),
):
    lab_id = _lab_id(db, token)
    query = select(Doctor).where(Doctor.lab_id == lab_id)
    if not include_inactive:
        query = query.where(Doctor.is_active.is_(True))
    return db.execute(query.order_by(func.lower(Doctor.name))).scalars().all()


@router.post("", response_model=DoctorResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("30/hour")
def create_doctor(
    request: Request,
    payload: DoctorCreate,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("manage_doctors")),
):
    lab_id = _lab_id(db, token)
    lab = db.execute(
        select(Lab)
        .where(Lab.id == lab_id, Lab.is_active.is_(True))
        .with_for_update()
    ).scalars().first()
    if not lab:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No active laboratory workspace is assigned.",
        )
    doctor_count = db.execute(
        select(func.count(Doctor.id)).where(Doctor.lab_id == lab_id)
    ).scalar_one()
    if doctor_count >= MAX_DOCTORS_PER_LAB:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"This laboratory has reached its limit of {MAX_DOCTORS_PER_LAB} "
                "referring doctors. Remove a directory entry before adding another."
            ),
        )

    doctor = Doctor(
        lab_id=lab_id,
        name=payload.name.strip(),
        email=str(payload.email).strip().lower(),
        phone=payload.phone.strip() if payload.phone else None,
        registration_number=(
            payload.registration_number.strip() if payload.registration_number else None
        ),
        clinic_name=payload.clinic_name.strip() if payload.clinic_name else None,
    )
    db.add(doctor)
    try:
        db.commit()
        db.refresh(doctor)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A doctor with this email is already in your laboratory directory.",
        ) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        logger.exception("Could not add a referring doctor.")
        raise HTTPException(status_code=500, detail="Could not save the doctor record.") from exc
    return doctor


@router.patch("/{doctor_id}", response_model=DoctorResponse)
def update_doctor(
    doctor_id: uuid.UUID,
    payload: DoctorUpdate,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("manage_doctors")),
):
    lab_id = _lab_id(db, token)
    doctor = db.execute(
        select(Doctor).where(Doctor.id == doctor_id, Doctor.lab_id == lab_id)
    ).scalar_one_or_none()
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor not found.")

    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail="Provide at least one field to update.")
    for field, value in changes.items():
        if isinstance(value, str):
            value = value.strip()
            if field == "email":
                value = value.lower()
        setattr(doctor, field, value)
    try:
        db.commit()
        db.refresh(doctor)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A doctor with this email is already in your laboratory directory.",
        ) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        logger.exception("Could not update a referring doctor.")
        raise HTTPException(status_code=500, detail="Could not update the doctor record.") from exc
    return doctor


@router.delete("/{doctor_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_doctor(
    doctor_id: uuid.UUID,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("manage_doctors")),
):
    lab_id = _lab_id(db, token)
    doctor = db.execute(
        select(Doctor).where(Doctor.id == doctor_id, Doctor.lab_id == lab_id)
    ).scalar_one_or_none()
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor not found.")
    if doctor.is_active:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Deactivate the doctor before removing the directory record.",
        )

    try:
        db.execute(
            update(Intake)
            .where(Intake.referring_doctor_id == doctor.id)
            .values(
                referring_doctor_id=None,
                referring_doctor=func.coalesce(Intake.referring_doctor, doctor.name),
            )
        )
        db.delete(doctor)
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        logger.exception("Could not remove a referring doctor.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not remove the doctor record.",
        ) from exc
