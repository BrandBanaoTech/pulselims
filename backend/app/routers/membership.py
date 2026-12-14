import logging
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

import anyio
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, aliased
from ..api.deps import require_lab_path_permission
from ..core.database import get_db
from ..core.rate_limit import limiter
from ..core.security import get_password_hash, verify_password
from ..models.lab import Lab
from ..models.labaccessaudit import LabAccessAuditLog
from ..models.labmembership import LabMembership, MembershipStatus
from ..models.user import User
from ..schemas.auth import TokenPayload
from ..schemas.membership import (
    LabAccessAuditResponse,
    LabRole,
    StaffInviteRequest,
    StaffInviteResponse,
    StaffInvitationAccept,
    StaffInvitationAcceptResponse,
    StaffResponse,
    StaffUpdate,
)
from ..services.email_service import send_lab_invitation_otp

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/labs/{lab_id}/staff")
INVITATION_TTL_MINUTES = 15
MAX_INVITATION_ATTEMPTS = 5


def _actor_id(token_payload: TokenPayload) -> uuid.UUID:
    try:
        return uuid.UUID(token_payload.sub)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token format.",
        ) from exc


def _actor_is_owner(lab: Lab, actor_id: uuid.UUID) -> bool:
    return lab.owner_id == actor_id


def _role_for(membership: LabMembership, lab: Lab) -> str:
    if membership.user_id == lab.owner_id:
        return LabRole.OWNER.value
    known_roles = {role.value for role in LabRole if role != LabRole.OWNER}
    return next(
        (role for role in membership.permissions or [] if role in known_roles),
        "restricted",
    )


def _staff_response(membership: LabMembership, user: User, lab: Lab) -> dict:
    return {
        "id": membership.id,
        "user_id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "role": _role_for(membership, lab),
        "status": membership.status,
        "created_at": membership.created_at,
        "updated_at": membership.updated_at,
    }


def _record_access_event(
    db: Session,
    lab_id: uuid.UUID,
    actor_user_id: Optional[uuid.UUID],
    target_user_id: Optional[uuid.UUID],
    action: str,
    details: Optional[dict] = None,
) -> None:
    db.add(
        LabAccessAuditLog(
            lab_id=lab_id,
            actor_user_id=actor_user_id,
            target_user_id=target_user_id,
            action=action,
            details=details or {},
        )
    )


def _active_membership_elsewhere(
    db: Session,
    user_id: uuid.UUID,
    lab_id: uuid.UUID,
) -> bool:
    return (
        db.execute(
            select(LabMembership.id)
            .join(Lab, Lab.id == LabMembership.lab_id)
            .where(
                LabMembership.user_id == user_id,
                LabMembership.lab_id != lab_id,
                LabMembership.status == MembershipStatus.ACTIVE,
                Lab.is_active.is_(True),
            )
        ).scalar_one_or_none()
        is not None
    )


def _expired(expires_at: Optional[datetime]) -> bool:
    if expires_at is None:
        return True
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    return expires_at <= datetime.now(timezone.utc)


@router.post(
    "/invite",
    response_model=StaffInviteResponse,
    status_code=status.HTTP_201_CREATED,
)
@limiter.limit("10/hour")
def invite_staff_member(
    request: Request,
    lab_id: uuid.UUID,
    invite: StaffInviteRequest,
    db: Session = Depends(get_db),
    token_payload: TokenPayload = Depends(require_lab_path_permission("manage_users")),
):
    if invite.role == LabRole.OWNER:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Laboratory ownership cannot be granted by invitation.",
        )

    actor_id = _actor_id(token_payload)
    lab = db.get(Lab, lab_id)
    if not lab or not lab.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Laboratory not found.")

    actor_is_owner = _actor_is_owner(lab, actor_id)
    if invite.role == LabRole.ADMIN and not actor_is_owner:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the laboratory owner can invite an administrator.",
        )

    email = str(invite.email).strip().lower()
    if db.execute(
        select(User.id).where(User.id == actor_id, func.lower(User.email) == email)
    ).scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot invite yourself.",
        )

    user = db.execute(
        select(User).where(func.lower(User.email) == email)
    ).scalars().first()
    account_setup_required = user is None
    membership = None

    if user:
        membership = db.execute(
            select(LabMembership).where(
                LabMembership.user_id == user.id,
                LabMembership.lab_id == lab_id,
            )
        ).scalars().first()
        is_pending_setup = (
            membership is not None
            and membership.status == MembershipStatus.PENDING
            and membership.account_setup_required
        )
        if not user.is_active and not is_pending_setup:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This account is unavailable for invitations.",
            )
        if _active_membership_elsewhere(db, user.id, lab_id):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This account already has an active laboratory workspace.",
            )
    else:
        user = User(
            email=email,
            full_name="Invited team member",
            hashed_password=get_password_hash(secrets.token_urlsafe(48)),
            is_active=False,
            is_verified=False,
        )
        db.add(user)
        try:
            db.flush()
        except IntegrityError as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email is already being created.",
            ) from exc

    if membership and membership.status == MembershipStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This person is already an active team member.",
        )
    if membership and membership.status == MembershipStatus.SUSPENDED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This member is suspended. Reactivate their access from the team list.",
        )

    otp = f"{secrets.randbelow(1_000_000):06d}"
    if membership is None:
        membership = LabMembership(
            user_id=user.id,
            lab_id=lab_id,
            status=MembershipStatus.PENDING,
            permissions=[invite.role.value],
            account_setup_required=account_setup_required,
        )
        db.add(membership)
    else:
        membership.permissions = [invite.role.value]
        membership.account_setup_required = account_setup_required

    membership.otp_hash = get_password_hash(otp)
    membership.otp_expires_at = datetime.now(timezone.utc) + timedelta(
        minutes=INVITATION_TTL_MINUTES
    )
    membership.otp_attempts = 0
    _record_access_event(
        db,
        lab_id,
        actor_id,
        user.id,
        "invitation.sent",
        {"role": invite.role.value},
    )

    try:
        db.commit()
        db.refresh(membership)
        anyio.from_thread.run(
            send_lab_invitation_otp,
            email,
            otp,
            lab.name,
            str(lab_id),
            INVITATION_TTL_MINUTES,
        )
    except RuntimeError as exc:
        membership.otp_hash = None
        membership.otp_expires_at = None
        membership.otp_attempts = 0
        _record_access_event(
            db,
            lab_id,
            actor_id,
            user.id,
            "invitation.delivery_failed",
            {"role": invite.role.value},
        )
        try:
            db.commit()
        except SQLAlchemyError:
            db.rollback()
            logger.exception("Could not invalidate an undelivered team invitation.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The invitation could not be delivered. You can retry from Team & Access.",
        ) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        logger.exception("Could not create a team invitation.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not create the team invitation.",
        ) from exc

    return StaffInviteResponse(
        message="Invitation sent. Ask the recipient to check their email.",
        expires_in_minutes=INVITATION_TTL_MINUTES,
    )


@router.post("/accept", response_model=StaffInvitationAcceptResponse)
@limiter.limit("5/minute")
def accept_staff_invitation(
    request: Request,
    lab_id: uuid.UUID,
    invite: StaffInvitationAccept,
    db: Session = Depends(get_db),
):
    email = str(invite.email).strip().lower()
    membership_row = db.execute(
        select(LabMembership, User, Lab)
        .join(User, User.id == LabMembership.user_id)
        .join(Lab, Lab.id == LabMembership.lab_id)
        .where(
            LabMembership.lab_id == lab_id,
            func.lower(User.email) == email,
            LabMembership.status == MembershipStatus.PENDING,
            Lab.is_active.is_(True),
        )
    ).first()
    if not membership_row:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This invitation is invalid or has expired.",
        )

    membership, user, lab = membership_row
    if not membership.otp_hash or membership.otp_attempts >= MAX_INVITATION_ATTEMPTS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This invitation is invalid or has expired. Ask the laboratory to resend it.",
        )
    if _expired(membership.otp_expires_at):
        membership.otp_hash = None
        membership.otp_expires_at = None
        membership.otp_attempts = 0
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This invitation has expired. Ask the laboratory to resend it.",
        )
    if not verify_password(invite.otp, membership.otp_hash):
        membership.otp_attempts += 1
        if membership.otp_attempts >= MAX_INVITATION_ATTEMPTS:
            membership.otp_hash = None
            membership.otp_expires_at = None
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The invitation code is invalid or expired.",
        )

    if _active_membership_elsewhere(db, user.id, lab_id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This account already has an active laboratory workspace.",
        )

    mobile_to_set = None
    if membership.account_setup_required:
        if not invite.full_name or not invite.password or not invite.mobile:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Name, mobile number, and a strong password are required to create your account.",
            )
        user.full_name = invite.full_name.strip()
        user.hashed_password = get_password_hash(invite.password)
        mobile_to_set = invite.mobile
        user.is_verified = True
        user.is_active = True
        membership.account_setup_required = False
    elif not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is unavailable. Contact the laboratory administrator.",
        )
    elif not user.mobile:
        if not invite.mobile:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="A mobile number is required to finish account setup.",
            )
        mobile_to_set = invite.mobile

    if mobile_to_set:
        duplicate_mobile = db.execute(
            select(User.id).where(
                User.mobile == mobile_to_set,
                User.id != user.id,
            )
        ).scalar_one_or_none()
        if duplicate_mobile:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This mobile number is already associated with another account.",
            )
        user.mobile = mobile_to_set

    user.default_lab_id = lab_id
    membership.status = MembershipStatus.ACTIVE
    membership.otp_hash = None
    membership.otp_expires_at = None
    membership.otp_attempts = 0
    _record_access_event(
        db,
        lab_id,
        user.id,
        user.id,
        "invitation.accepted",
        {"role": _role_for(membership, lab)},
    )
    try:
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        logger.exception("Could not activate a team invitation.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not accept the invitation. Please try again.",
        ) from exc

    return StaffInvitationAcceptResponse(
        message="Invitation accepted. You can now sign in.",
    )


@router.get("", response_model=list[StaffResponse])
def get_lab_staff(
    lab_id: uuid.UUID,
    db: Session = Depends(get_db),
    token_payload: TokenPayload = Depends(require_lab_path_permission("manage_users")),
):
    lab = db.get(Lab, lab_id)
    if not lab or not lab.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Laboratory not found.")
    rows = db.execute(
        select(LabMembership, User)
        .join(User, User.id == LabMembership.user_id)
        .where(LabMembership.lab_id == lab_id)
        .order_by(LabMembership.created_at.asc())
    ).all()
    return [_staff_response(membership, user, lab) for membership, user in rows]


@router.get("/audit", response_model=list[LabAccessAuditResponse])
def get_lab_access_audit(
    lab_id: uuid.UUID,
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    token_payload: TokenPayload = Depends(require_lab_path_permission("manage_users")),
):
    actor = aliased(User)
    target = aliased(User)
    rows = db.execute(
        select(
            LabAccessAuditLog,
            actor.full_name,
            target.full_name,
        )
        .outerjoin(actor, actor.id == LabAccessAuditLog.actor_user_id)
        .outerjoin(target, target.id == LabAccessAuditLog.target_user_id)
        .where(LabAccessAuditLog.lab_id == lab_id)
        .order_by(LabAccessAuditLog.created_at.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    return [
        {
            "id": audit.id,
            "action": audit.action,
            "actor_name": actor_name,
            "target_name": target_name,
            "details": audit.details or {},
            "created_at": audit.created_at,
        }
        for audit, actor_name, target_name in rows
    ]


@router.patch("/{user_id}", response_model=StaffResponse)
def update_staff_member(
    lab_id: uuid.UUID,
    user_id: uuid.UUID,
    staff_update: StaffUpdate,
    db: Session = Depends(get_db),
    token_payload: TokenPayload = Depends(require_lab_path_permission("manage_users")),
):
    actor_id = _actor_id(token_payload)
    lab = db.get(Lab, lab_id)
    if not lab or not lab.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Laboratory not found.")
    actor_is_owner = _actor_is_owner(lab, actor_id)
    membership_row = db.execute(
        select(LabMembership, User)
        .join(User, User.id == LabMembership.user_id)
        .where(LabMembership.lab_id == lab_id, LabMembership.user_id == user_id)
    ).first()
    if not membership_row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Team member not found.")

    membership, user = membership_row
    current_role = _role_for(membership, lab)
    if user_id == actor_id or user_id == lab.owner_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot change your own access or the laboratory owner's access.",
        )
    if not actor_is_owner and current_role in {LabRole.ADMIN.value, LabRole.OWNER.value}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the laboratory owner can manage administrators.",
        )
    if staff_update.role == LabRole.OWNER:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Laboratory ownership cannot be granted through team roles.",
        )
    if staff_update.role == LabRole.ADMIN and not actor_is_owner:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the laboratory owner can assign the administrator role.",
        )
    if staff_update.status == MembershipStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pending access can only be granted by accepting an invitation.",
        )

    previous_role = current_role
    previous_status = membership.status.value
    if staff_update.role is not None:
        membership.permissions = [staff_update.role.value]
    if staff_update.status is not None:
        membership.status = staff_update.status

    _record_access_event(
        db,
        lab_id,
        actor_id,
        user_id,
        "membership.updated",
        {
            "from_role": previous_role,
            "to_role": staff_update.role.value if staff_update.role else previous_role,
            "from_status": previous_status,
            "to_status": (
                staff_update.status.value
                if staff_update.status
                else previous_status
            ),
        },
    )
    try:
        db.commit()
        db.refresh(membership)
    except SQLAlchemyError as exc:
        db.rollback()
        logger.exception("Could not update team member access.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not update team member access.",
        ) from exc
    return _staff_response(membership, user, lab)


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_staff_member(
    lab_id: uuid.UUID,
    user_id: uuid.UUID,
    db: Session = Depends(get_db),
    token_payload: TokenPayload = Depends(require_lab_path_permission("manage_users")),
):
    actor_id = _actor_id(token_payload)
    lab = db.get(Lab, lab_id)
    if not lab or not lab.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Laboratory not found.")
    actor_is_owner = _actor_is_owner(lab, actor_id)
    membership_row = db.execute(
        select(LabMembership, User)
        .join(User, User.id == LabMembership.user_id)
        .where(LabMembership.lab_id == lab_id, LabMembership.user_id == user_id)
    ).first()
    if not membership_row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Team member not found.")

    membership, user = membership_row
    role = _role_for(membership, lab)
    if user_id == actor_id or user_id == lab.owner_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot remove your own access or the laboratory owner.",
        )
    if not actor_is_owner and role in {LabRole.ADMIN.value, LabRole.OWNER.value}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the laboratory owner can remove administrators.",
        )

    _record_access_event(
        db,
        lab_id,
        actor_id,
        user_id,
        "membership.removed",
        {"role": role, "status": membership.status.value},
    )
    if user.default_lab_id == lab_id:
        another_lab_id = db.execute(
            select(LabMembership.lab_id)
            .join(Lab, Lab.id == LabMembership.lab_id)
            .where(
                LabMembership.user_id == user_id,
                LabMembership.lab_id != lab_id,
                LabMembership.status == MembershipStatus.ACTIVE,
                Lab.is_active.is_(True),
            )
            .limit(1)
        ).scalar_one_or_none()
        user.default_lab_id = another_lab_id
    db.delete(membership)
    try:
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        logger.exception("Could not remove team member access.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not remove team member access.",
        ) from exc
