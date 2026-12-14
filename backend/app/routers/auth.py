import uuid
import time
import logging
import secrets
import hashlib
import hmac
from fastapi import APIRouter, Depends, HTTPException, status, BackgroundTasks, Request, Response
from sqlalchemy.orm import Session
from sqlalchemy import select, or_
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import Request as GoogleAuthRequest
from google.oauth2 import id_token

from ..core.database import get_db
from ..api.deps import expand_lab_permissions, get_current_token_payload
from ..services.otp_service import generate_stateless_otp, verify_stateless_otp
from ..core.rate_limit import limiter
from ..core.security import create_access_token, get_password_hash, verify_password
from ..services.email_service import send_password_reset_otp, send_registration_otp
from ..models.user import User
from ..models.lab import Lab
from ..models.labmembership import LabMembership, MembershipStatus
from ..schemas.auth import (
    GoogleSignInRequest,
    LoginOTPResponse,
    LoginWithOTPRequest,
    OTPResponse,
    OwnerRegisterRequest,
    PasswordResetConfirm,
    PasswordResetConfirmResponse,
    PasswordResetRequest,
    PasswordResetRequestResponse,
    SendLoginOTP,
    SendRegistrationOTP,
    Token,
    TokenPayload,
    UserResponse,
)
from ..core.config import settings

router = APIRouter(prefix="/auth", tags=["Authentication"])
logger = logging.getLogger(__name__)
PASSWORD_RESET_PURPOSE = "password_reset"
PASSWORD_RESET_EXPIRES_MINUTES = 15


def _password_reset_target(email: str, password_hash: str) -> str:
    fingerprint = hmac.new(
        settings.SECRET_KEY.encode("utf-8"),
        password_hash.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"user-password-reset:{email.lower()}:{fingerprint}"


def _build_token_response(db: Session, user: User) -> dict:
    membership_query = (
        select(LabMembership)
        .join(Lab, Lab.id == LabMembership.lab_id)
        .where(
            LabMembership.user_id == user.id,
            LabMembership.status == MembershipStatus.ACTIVE,
            Lab.is_active.is_(True),
        )
        .order_by(LabMembership.created_at)
    )
    memberships = db.execute(membership_query).scalars().all()
    membership = next(
        (item for item in memberships if item.lab_id == user.default_lab_id),
        memberships[0] if memberships else None,
    )

    if membership and user.default_lab_id != membership.lab_id:
        user.default_lab_id = membership.lab_id
        db.commit()
        db.refresh(user)

    raw_permissions = list(membership.permissions or []) if membership else []
    permissions = sorted(expand_lab_permissions(raw_permissions))
    is_owner = "*" in permissions
    is_admin = "admin" in raw_permissions or any(
        permission in permissions for permission in ("manage_users", "manage_lab_settings")
    )
    is_reviewer = "reviewer" in raw_permissions or "approve_reports" in permissions
    if user.is_platform_admin:
        role = "Platform Admin"
    elif is_owner:
        role = "Owner"
    elif is_admin:
        role = "Admin"
    elif is_reviewer:
        role = "Reviewer"
    elif membership:
        role = "Staff"
    else:
        role = "User"

    user_data = {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "mobile": user.mobile,
        "default_lab": membership.lab.name if membership else None,
        "default_lab_id": membership.lab_id if membership else None,
        "role": role,
        "permissions": permissions,
        "is_active": user.is_active,
        "is_verified": user.is_verified,
        "is_platform_admin": user.is_platform_admin,
        "created_at": user.created_at,
        "theme_preference": "light",
        "logo_url": membership.lab.logo_url if membership else None,
    }

    return {
        "access_token": create_access_token(
            subject=user.id,
            email=user.email,
            mobile=user.mobile or "",
            is_superadmin=user.is_platform_admin,
            token_version=user.token_version,
        ),
        "token_type": "bearer",
        "user": user_data,
    }


def _has_privileged_access(db: Session, user: User) -> bool:
    if user.is_platform_admin:
        return True

    privileged_permissions = {
        "owner",
        "admin",
        "reviewer",
        "manage_users",
        "manage_lab_settings",
        "review_reports",
        "approve_reports",
        "release_reports",
    }
    memberships = db.execute(
        select(LabMembership.permissions)
        .join(Lab, Lab.id == LabMembership.lab_id)
        .where(
            LabMembership.user_id == user.id,
            LabMembership.status == MembershipStatus.ACTIVE,
            Lab.is_active.is_(True),
        )
    ).scalars().all()
    return any(
        privileged_permissions.intersection(permissions or [])
        or {
            "manage_users",
            "manage_lab_settings",
            "review_reports",
            "approve_reports",
            "release_reports",
        }.intersection(
            expand_lab_permissions(permissions)
        )
        for permissions in memberships
    )


# ==========================================
# 1. REGISTER: REQUEST OTPs (Stateless Cryptography)
# ==========================================
@router.post("/request-otp", response_model=OTPResponse, status_code=status.HTTP_200_OK)
@limiter.limit("3/hour")
def request_registration_otps(
    payload: SendRegistrationOTP, 
    background_tasks: BackgroundTasks, 
    request: Request, # 👈 Injected to get the attacker's IP
    db: Session = Depends(get_db)
):
    """
    Validates user does not exist, generates stateless OTPs, and hands the 
    cryptographic state tokens back to the frontend.
    Zero-Knowledge OTP Generation.
    Impervious to User Enumeration, Timing Attacks, and SMS Bombing.
    """
    start_time = time.time()
    clean_email = payload.email.lower()
    clean_mobile = payload.mobile

    # 🛡️ LAYER 1: MULTI-VECTOR RATE LIMITING (Ultra-Fast RAM Check)
    # 1a. Block the physical device/server if it makes more than 5 requests per minute
    # client_ip = request.client.host if request.client else "unknown"
    # enforce_rate_limit(key_prefix="reg_ip", identifier=client_ip, max_requests=5, window_seconds=60)
    
    # 1b. Block specific phone numbers and emails from being spammed
    # enforce_rate_limit(key_prefix="reg_mobile", identifier=clean_mobile, max_requests=3, window_seconds=60)
    # enforce_rate_limit(key_prefix="reg_email", identifier=clean_email, max_requests=3, window_seconds=60)

    # ⚡ FAST QUERY: SQLAlchemy 2.0 Syntax
    stmt = select(User).where(
        or_(User.email == clean_email, User.mobile == clean_mobile)
    )
    existing_user = db.execute(stmt).scalars().first()

    # 🛡️ LAYER 2: ENUMERATION DEFENSE (Always generate tokens to equal CPU load)
    # mobile_otp, mobile_token = generate_stateless_otp(clean_mobile)
    email_otp, email_token = generate_stateless_otp(clean_email, purpose="registration")

    if not existing_user:
        background_tasks.add_task(send_registration_otp, clean_email, email_otp)

    
    # 🛡️ LAYER 3: TIMING EQUALIZATION 
    # Ensure every single request takes exactly 150ms to prevent latency guessing
    elapsed = time.time() - start_time
    target_latency = 0.150 
    if elapsed < target_latency:
        time.sleep(target_latency - elapsed)

    return OTPResponse(
        message="Please check your email. OTPs sent successfully.",
        email_verification_token=email_token,
        mobile_verification_token="",
        expires_in_minutes=10
    )


# ==========================================
# 2. REGISTER: VERIFY & REGISTER THE LAB OWNER
# ==========================================
@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
def register_owner(
    request: Request,
    user_in: OwnerRegisterRequest,
    db: Session = Depends(get_db),
):
    """
    Registers a new Lab Owner. 
    Mathematically verifies the OTPs using the tokens provided by the frontend.
    """
    clean_email = user_in.email.lower()
    clean_mobile = user_in.mobile

    # 1. Verify Cryptographic Tokens
    # if not verify_stateless_otp(clean_mobile, user_in.mobile_otp, user_in.mobile_verification_token):
    #     raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired Mobile OTP.")

    if not verify_stateless_otp(
        clean_email,
        user_in.email_otp,
        user_in.email_verification_token,
        purpose="registration",
    ):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired Email OTP.")
    
    # 2. Final Race-Condition Check
    stmt = select(User).where(
        or_(User.email == clean_email, User.mobile == clean_mobile)
    )
    if db.execute(stmt).scalars().first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Account registration conflict. Please log in instead."
        )
    
    # 3. Securely hash password and save
    hashed_password = get_password_hash(user_in.password)

    new_user = User(
        email=clean_email,
        full_name=user_in.full_name,
        mobile=clean_mobile,
        hashed_password=hashed_password,
        is_active=True,
        is_verified=True, 
    )
    
    db.add(new_user)
    
    # 🛡️ STRICT TRANSACTION HANDLING
    try:
        db.commit()
        db.refresh(new_user)
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="A database error occurred during registration."
        )
    
    return new_user


# ==========================================
# 4. PASSWORD, OTP LOGIN FLOW
# ==========================================
@router.post("/request-login-otp", response_model=LoginOTPResponse, status_code=status.HTTP_200_OK)
@limiter.limit("5/minute")
def request_login_otp(
    request: Request,
    payload: SendLoginOTP, 
    background_tasks: BackgroundTasks, 
    db: Session = Depends(get_db)
):
    """
    Step 1 of Passwordless Login: Validates user exists and dispatches SMS.
    Step 1: Validates user exists and dispatches SMS.
    Uses strict Latency Equalization & Payload padding to prevent enumeration bots.
    """
    start_time = time.time()
    clean_mobile = payload.mobile
    password = payload.password
    # 🛡️ RATE LIMITING: Prevent SMS Bombing & Database CPU Spikes
    # enforce_rate_limit(key_prefix="login_otp", identifier=clean_mobile, max_requests=3, window_seconds=60)


    # 1. Ensure user actually exists and is active
    stmt = select(User).where(User.mobile == clean_mobile)
    user = db.execute(stmt).scalars().first()

     # 2. DEFENSE IN DEPTH: Timing Equalization
    if not user:
        # 🚨 CRITICAL: CPU spends time hashing to prevent user enumeration
        verify_password(password, settings.DUMMY_HASH)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, 
            detail="Incorrect mobile number or password."
        )
    
    # 3. Verify Real Password
    if not verify_password(password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, 
            detail="Incorrect mobile number or password."
        )
    
    if getattr(user, 'is_active', False) is False:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, 
            detail="This account has been deactivated."
        )
    
    # 2. Process logic exactly the same to equalize CPU cycles
    if user.is_active:
        email_otp, email_token = generate_stateless_otp(user.email, purpose="login")
        # background_tasks.add_task(send_email, user.email, email_otp)
        background_tasks.add_task(send_registration_otp, user.email, email_otp)
        # mobile_otp, mobile_token = generate_stateless_otp(clean_mobile)  # 2. Generate Cryptographic State
        # background_tasks.add_task(send_sms, clean_mobile, mobile_otp) # 3. Dispatch Non-Blocking SMS
    
    # 4. LATENCY EQUALIZATION: Pad execution time to stop millisecond fingerprinting
    elapsed = time.time() - start_time
    target_latency = 0.350 
    if elapsed < target_latency:
        time.sleep(target_latency - elapsed)
    
    return LoginOTPResponse(
        message="OTP sent successfully.",
        mobile_verification_token=email_token,
        expires_in_minutes=10
    )



@router.post("/login", response_model=Token, status_code=status.HTTP_200_OK)
@limiter.limit("10/minute")
def login_with_otp(
    request: Request,
    login_request: LoginWithOTPRequest,
    db: Session = Depends(get_db)
):
    """
    Step 2 of Passwordless Login: Verifies the OTP and issues the JWT.
    """
    clean_mobile = login_request.mobile

    # 2. Fetch User
    stmt = select(User).where(User.mobile == clean_mobile)
    user = db.execute(stmt).scalars().first()

    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired OTP.",
        )

    # 1. Verify Cryptographic Token
    is_valid = verify_stateless_otp(
        target=user.email,
        plain_otp=login_request.mobile_otp,
        verification_token=login_request.mobile_verification_token,
        purpose="login",
    )
    
    if not is_valid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, 
            detail="Invalid or expired OTP."
        )


    return _build_token_response(db, user)


@router.post("/google", response_model=Token, status_code=status.HTTP_200_OK)
@limiter.limit("10/minute")
def google_sign_in(
    request: Request,
    payload: GoogleSignInRequest,
    db: Session = Depends(get_db),
):
    if not settings.GOOGLE_CLIENT_ID:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google sign-in is not configured.",
        )

    try:
        claims = id_token.verify_oauth2_token(
            payload.credential,
            GoogleAuthRequest(),
            audience=settings.GOOGLE_CLIENT_ID,
        )
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google sign-in could not be verified. Please try again.",
        )
    except GoogleAuthError:
        logger.exception("Google token verification service failed.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google sign-in is temporarily unavailable.",
        )

    subject = claims.get("sub")
    email = claims.get("email", "").strip().lower()
    if not subject or not email or claims.get("email_verified") is not True:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="A verified Google email is required to sign in.",
        )

    user_by_subject = db.execute(
        select(User).where(User.google_sub == subject)
    ).scalars().first()
    user_by_email = db.execute(
        select(User).where(User.email == email)
    ).scalars().first()

    if user_by_subject and user_by_email and user_by_subject.id != user_by_email.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This Google account conflicts with an existing account. Contact support.",
        )

    user = user_by_subject or user_by_email
    if user:
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This account has been deactivated.",
            )
        if user.google_sub and user.google_sub != subject:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This email is already linked to a different Google account.",
            )
        if user_by_subject and user.email.lower() != email:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="The email on this Google account has changed. Contact support to update your account.",
            )

        user.google_sub = subject
        user.is_verified = True
    else:
        google_name = claims.get("name")
        full_name = google_name.strip() if isinstance(google_name, str) else ""
        if not full_name:
            full_name = email.split("@", 1)[0]
        user = User(
            email=email,
            mobile=None,
            full_name=full_name[:150],
            hashed_password=get_password_hash(secrets.token_urlsafe(64)),
            google_sub=subject,
            is_active=True,
            is_verified=True,
        )
        db.add(user)

    if _has_privileged_access(db, user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Privileged accounts must sign in with their password and email verification code.",
        )

    try:
        db.commit()
        db.refresh(user)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This account changed during sign-in. Please try again.",
        )

    return _build_token_response(db, user)


@router.post(
    "/password-reset/request",
    response_model=PasswordResetRequestResponse,
    status_code=status.HTTP_200_OK,
)
@limiter.limit("3/hour")
def request_password_reset(
    request: Request,
    payload: PasswordResetRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    email = str(payload.email).strip().lower()
    user = db.execute(select(User).where(User.email == email)).scalars().first()
    eligible_user = (
        user is not None
        and user.is_active
        and user.mobile is not None
        and not user.is_platform_admin
    )
    password_hash = (
        user.hashed_password if eligible_user else settings.DUMMY_HASH
    )
    target = _password_reset_target(email, password_hash)
    otp, verification_token = generate_stateless_otp(
        target,
        purpose=PASSWORD_RESET_PURPOSE,
        expires_in_minutes=PASSWORD_RESET_EXPIRES_MINUTES,
    )

    if eligible_user:
        background_tasks.add_task(
            send_password_reset_otp,
            user.email,
            otp,
            PASSWORD_RESET_EXPIRES_MINUTES,
        )

    return PasswordResetRequestResponse(
        message="If an active account matches this email, a reset code has been sent.",
        verification_token=verification_token,
        expires_in_minutes=PASSWORD_RESET_EXPIRES_MINUTES,
    )


@router.post(
    "/password-reset/confirm",
    response_model=PasswordResetConfirmResponse,
    status_code=status.HTTP_200_OK,
)
@limiter.limit("5/minute")
def confirm_password_reset(
    request: Request,
    payload: PasswordResetConfirm,
    db: Session = Depends(get_db),
):
    email = str(payload.email).strip().lower()
    user = db.execute(select(User).where(User.email == email)).scalars().first()
    eligible_user = (
        user is not None
        and user.is_active
        and user.mobile is not None
        and not user.is_platform_admin
    )
    password_hash = (
        user.hashed_password if eligible_user else settings.DUMMY_HASH
    )
    target = _password_reset_target(email, password_hash)

    if (
        not eligible_user
        or not verify_stateless_otp(
            target,
            payload.otp,
            payload.verification_token,
            purpose=PASSWORD_RESET_PURPOSE,
        )
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The reset code is invalid or expired. Request a new code.",
        )

    user.hashed_password = get_password_hash(payload.new_password)
    user.token_version += 1
    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        logger.exception("Password reset failed.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not reset the password. Please try again.",
        )

    return PasswordResetConfirmResponse(
        message="Password reset successfully. You can now sign in."
    )


# # ==========================================
# # 4. LOGIN: STANDARD OAUTH2 (Swagger UI & Admins)
# # ==========================================
# @router.post("/login", response_model=Token)
# def login_access_token(
#     db: Session = Depends(get_db), 
#     form_data: OAuth2PasswordRequestForm = Depends()
# ):
#     clean_email = form_data.username.lower()
    
#     user = db.execute(select(User).where(User.email == clean_email)).scalars().first()

#     auth_exception = HTTPException(
#         status_code=status.HTTP_401_UNAUTHORIZED,
#         detail="Incorrect email or password",
#         headers={"WWW-Authenticate": "Bearer"},
#     )

#     if not user or not verify_password(form_data.password, user.hashed_password):
#         raise auth_exception

#     if not getattr(user, 'is_active', False):
#         raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account deactivated.")

#     if not user.default_lab_id:
#         first_membership = db.execute(
#             select(LabMembership).where(LabMembership.user_id == user.id, LabMembership.status == "ACTIVE")
#         ).scalars().first()
        
#         if first_membership:
#             user.default_lab_id = first_membership.lab_id
#             db.commit()
#             db.refresh(user)

#     access_token = create_access_token(subject=user.id, email=user.email, mobile=str(user.mobile))

#     return {"access_token": access_token, "token_type": "bearer", "user": user}


# ==========================================
# 4. REFRESH ACCESS TOKEN
# ==========================================
@router.post("/refresh", response_model=Token)
def refresh_access_token(
    db: Session = Depends(get_db),
    current_token: TokenPayload = Depends(get_current_token_payload) 
):
    """
    Seamlessly updates a user's JWT session without requiring a password.
    """
    user_uuid = uuid.UUID(current_token.sub)
    
    stmt = select(User).where(User.id == user_uuid)
    user = db.execute(stmt).scalars().first()

    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is missing or deactivated."
        )

    return _build_token_response(db, user)


@router.post("/logout")
async def logout(
    response: Response,
    db: Session = Depends(get_db),
    current_token: TokenPayload = Depends(get_current_token_payload),
):
    """Revokes all access tokens for this account and clears the refresh cookie."""
    user = db.execute(
        select(User).where(User.id == uuid.UUID(current_token.sub))
    ).scalars().first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User account not found.")
    user.token_version += 1
    db.commit()
    response.delete_cookie("refresh_token")
    return {"message": "Successfully logged out"}