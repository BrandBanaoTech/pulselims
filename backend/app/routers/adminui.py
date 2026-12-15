import hashlib
import hmac
import uuid
import logging
import json
from decimal import Decimal
from typing import List, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, Request, Form, status, HTTPException, UploadFile, File
from fastapi.responses import HTMLResponse, RedirectResponse, JSONResponse
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel, Field, TypeAdapter, ValidationError
from sqlalchemy import select, func
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

# Database & Models
from ..core.database import get_db
from ..core.config import settings
from ..core.rate_limit import limiter
from ..models.user import User
from ..models.lab import Lab
from ..models.testdictionary import (
    MasterCatalogTest,
    DepartmentEnum,
    SampleTypeEnum,
)
from ..schemas.testdictionary import MasterCatalogParameterInput
from ..services.master_catalog import set_master_test_parameters

# Security
from ..api.deps import require_admin_cookie
from ..core.security import verify_password, create_access_token, get_password_hash, decode_access_token
from ..schemas.auth import StrongPassword
from ..services.email_service import send_admin_login_otp, send_admin_password_reset_otp
from ..services.otp_service import create_otp_challenge, verify_otp_challenge

# 🚀 FIX 1: Use standard Python logging, NOT asyncio.log
logger = logging.getLogger(__name__)

def require_local_admin_portal(request: Request) -> None:
    client_host = request.client.host if request.client else ""
    if (
        not settings.DEBUG
        or not settings.ADMIN_PORTAL_ENABLED
        or client_host not in {"127.0.0.1", "::1", "localhost"}
    ):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found.")


router = APIRouter(
    prefix="/admin",
    tags=["Admin UI"],
    dependencies=[Depends(require_local_admin_portal)],
)
templates = Jinja2Templates(directory="templates")
ADMIN_PASSWORD_RESET_PURPOSE = "admin_password_reset"
ADMIN_PASSWORD_RESET_EXPIRES_MINUTES = 15
ADMIN_LOGIN_PURPOSE = "admin_login"
ADMIN_LOGIN_EXPIRES_MINUTES = 10


def _admin_password_reset_target(email: str, password_hash: str) -> str:
    fingerprint = hmac.new(
        settings.SECRET_KEY.encode("utf-8"),
        password_hash.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"admin-password-reset:{email.lower()}:{fingerprint}"


def _admin_login_target(email: str, password_hash: str) -> str:
    fingerprint = hmac.new(
        settings.SECRET_KEY.encode("utf-8"),
        password_hash.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"admin-login:{email.lower()}:{fingerprint}"


def _render_admin_password_reset_form(
    request: Request,
    email: str,
    verification_token: str,
    message: str,
    error: Optional[str] = None,
    status_code: int = status.HTTP_200_OK,
):
    return templates.TemplateResponse(
        request=request,
        name="admin_reset_password.html",
        context={
            "email": email,
            "verification_token": verification_token,
            "message": message,
            "error": error,
        },
        status_code=status_code,
        headers={"Cache-Control": "no-store"},
    )

# ==========================================
# SCHEMAS
# ==========================================
class AdminTestCreate(BaseModel):
    official_name: str
    loinc_code: Optional[str] = None
    department: DepartmentEnum
    sample_type: SampleTypeEnum
    default_tat: str
    default_price: Decimal
    pdf_result_fields: List[str] = Field(default_factory=list)
    parameters: Optional[List[MasterCatalogParameterInput]] = None
    clinical_guidelines: Optional[str] = None

class AdminTestUpdate(BaseModel):
    official_name: str
    loinc_code: Optional[str] = None
    department: DepartmentEnum
    sample_type: SampleTypeEnum
    default_tat: str
    default_price: Decimal
    pdf_result_fields: Optional[List[str]] = None
    parameters: Optional[List[MasterCatalogParameterInput]] = None
    clinical_guidelines: Optional[str] = None

class BulkDeleteRequest(BaseModel):
    test_ids: List[uuid.UUID]


# ==========================================
# 1. LOGIN & LOGOUT
# ==========================================
@router.get("/login", response_class=HTMLResponse)
def login_page(request: Request, password_reset: bool = False):
    return templates.TemplateResponse(
        request=request,
        name="admin_login.html",
        context={
            "success": (
                "Your password has been reset. Sign in with your new password."
                if password_reset
                else None
            )
        },
        headers={"Cache-Control": "no-store"},
    )

@router.post("/login")
@limiter.limit("5/minute")
def process_login(
    request: Request,
    background_tasks: BackgroundTasks,
    email: str = Form(...),
    password: Optional[str] = Form(None),
    otp: Optional[str] = Form(None),
    verification_token: Optional[str] = Form(None, max_length=256),
    db: Session = Depends(get_db)
):
    clean_email = email.strip().lower()
    user = db.execute(select(User).where(User.email == clean_email)).scalars().first()

    if not otp:
        password_valid = verify_password(
            password or "",
            user.hashed_password if user else settings.DUMMY_HASH,
        )
        if not user or not password_valid or not user.is_platform_admin or not user.is_active:
            return templates.TemplateResponse(
                request=request,
                name="admin_login.html",
                context={"error": "Invalid email or password.", "email": clean_email},
                status_code=status.HTTP_401_UNAUTHORIZED,
                headers={"Cache-Control": "no-store"},
            )

        otp, state_token = create_otp_challenge(
            db,
            _admin_login_target(clean_email, user.hashed_password),
            purpose=ADMIN_LOGIN_PURPOSE,
            expires_in_minutes=ADMIN_LOGIN_EXPIRES_MINUTES,
        )
        background_tasks.add_task(
            send_admin_login_otp,
            user.email,
            otp,
            ADMIN_LOGIN_EXPIRES_MINUTES,
        )
        return templates.TemplateResponse(
            request=request,
            name="admin_login.html",
            context={
                "step": "verify",
                "email": clean_email,
                "verification_token": state_token,
                "message": "A verification code has been sent to your administrator email.",
            },
            headers={"Cache-Control": "no-store"},
        )

    if (
        not user
        or not user.is_platform_admin
        or not user.is_active
        or not verification_token
        or not verify_otp_challenge(
            db,
            _admin_login_target(clean_email, user.hashed_password),
            otp,
            verification_token,
            purpose=ADMIN_LOGIN_PURPOSE,
        )
    ):
        return templates.TemplateResponse(
            request=request,
            name="admin_login.html",
            context={
                "step": "verify",
                "email": clean_email,
                "verification_token": verification_token,
                "error": "The verification code is invalid or expired. Sign in again to request another code.",
            },
            status_code=status.HTTP_401_UNAUTHORIZED,
            headers={"Cache-Control": "no-store"},
        )

    token = create_access_token(
        subject=str(user.id), 
        email=user.email, 
        mobile=user.mobile or "",
        is_superadmin=True,
        token_version=user.token_version,
    )
    
    response = RedirectResponse(url="/admin/dashboard", status_code=status.HTTP_303_SEE_OTHER)
    # Ensure this cookie name exactly matches what `require_admin_cookie` in deps.py is looking for!
    response.set_cookie(
        "platform_admin_session",
        token,
        httponly=True,
        secure=not settings.DEBUG,
        samesite="lax",
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )
    response.headers["Cache-Control"] = "no-store"
    
    # return response
    return response


@router.get("/forgot-password", response_class=HTMLResponse)
def forgot_admin_password_page(request: Request):
    return templates.TemplateResponse(
        request=request,
        name="admin_forgot_password.html",
        headers={"Cache-Control": "no-store"},
    )


@router.post("/forgot-password", response_class=HTMLResponse)
@limiter.limit("3/hour")
def request_admin_password_reset(
    request: Request,
    background_tasks: BackgroundTasks,
    email: str = Form(..., max_length=320),
    db: Session = Depends(get_db),
):
    clean_email = email.strip().lower()
    user = db.execute(select(User).where(User.email == clean_email)).scalars().first()
    eligible_admin = user is not None and user.is_platform_admin and user.is_active
    password_hash = (
        user.hashed_password
        if user is not None and eligible_admin
        else settings.DUMMY_HASH
    )
    reset_target = _admin_password_reset_target(clean_email, password_hash)
    otp, verification_token = create_otp_challenge(
        db,
        reset_target,
        purpose=ADMIN_PASSWORD_RESET_PURPOSE,
        expires_in_minutes=ADMIN_PASSWORD_RESET_EXPIRES_MINUTES,
    )

    if user is not None and eligible_admin:
        background_tasks.add_task(
            send_admin_password_reset_otp,
            user.email,
            otp,
            ADMIN_PASSWORD_RESET_EXPIRES_MINUTES,
        )

    return _render_admin_password_reset_form(
        request=request,
        email=clean_email,
        verification_token=verification_token,
        message=(
            "If an active platform admin account matches this email, "
            "a reset code has been sent."
        ),
    )


@router.post("/reset-password", response_class=HTMLResponse)
@limiter.limit("5/minute")
def reset_admin_password(
    request: Request,
    email: str = Form(..., max_length=320),
    otp: str = Form(..., min_length=6, max_length=6),
    verification_token: str = Form(..., max_length=256),
    new_password: str = Form(..., min_length=12, max_length=128),
    confirm_password: str = Form(..., min_length=12, max_length=128),
    db: Session = Depends(get_db),
):
    clean_email = email.strip().lower()
    user = db.execute(select(User).where(User.email == clean_email)).scalars().first()
    eligible_admin = user is not None and user.is_platform_admin and user.is_active
    password_hash = (
        user.hashed_password
        if user is not None and eligible_admin
        else settings.DUMMY_HASH
    )
    reset_target = _admin_password_reset_target(clean_email, password_hash)

    if user is None or not eligible_admin or not verify_otp_challenge(
        db,
        reset_target,
        otp,
        verification_token,
        purpose=ADMIN_PASSWORD_RESET_PURPOSE,
    ):
        return _render_admin_password_reset_form(
            request=request,
            email=clean_email,
            verification_token=verification_token,
            message="Enter the code sent to your email.",
            error="The reset code is invalid or expired. Request a new code.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    if new_password != confirm_password:
        return _render_admin_password_reset_form(
            request=request,
            email=clean_email,
            verification_token=verification_token,
            message="Enter the code sent to your email.",
            error="The passwords do not match.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    try:
        TypeAdapter(StrongPassword).validate_python(new_password)
    except ValidationError:
        return _render_admin_password_reset_form(
            request=request,
            email=clean_email,
            verification_token=verification_token,
            message="Enter the code sent to your email.",
            error=(
                "Use 12–128 characters with at least one uppercase letter, "
                "one lowercase letter, one number, and one symbol."
            ),
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    user.hashed_password = get_password_hash(new_password)
    user.token_version += 1
    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        logger.exception("Admin password reset failed for user %s", user.id)
        return _render_admin_password_reset_form(
            request=request,
            email=clean_email,
            verification_token=verification_token,
            message="Enter the code sent to your email.",
            error="We could not reset the password. Please try again.",
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    response = RedirectResponse(
        url="/admin/login?password_reset=true",
        status_code=status.HTTP_303_SEE_OTHER,
    )
    response.headers["Cache-Control"] = "no-store"
    return response


@router.get("/logout")
def logout(request: Request, db: Session = Depends(get_db)):
    token = request.cookies.get("platform_admin_session")
    if token:
        try:
            payload = decode_access_token(token)
            user = db.execute(
                select(User).where(User.id == uuid.UUID(payload["sub"]))
            ).scalars().first()
        except (HTTPException, KeyError, ValueError):
            user = None

        if user and payload.get("ver", 0) == user.token_version:
            user.token_version += 1
            db.commit()

    response = RedirectResponse(url="/admin/login", status_code=status.HTTP_303_SEE_OTHER)
    response.delete_cookie("platform_admin_session")
    return response


# ==========================================
# 2. TABBED DASHBOARD UI
# ==========================================
@router.get("/dashboard", response_class=HTMLResponse)
def admin_dashboard(
    request: Request, 
    tab: str = "overview", 
    db: Session = Depends(get_db),
    admin_user: dict = Depends(require_admin_cookie) 
):
    context = {
        "request": request,
        "admin_email": admin_user.get("email", "Platform Admin"),
        "current_tab": tab,
        "departments": [d.value for d in DepartmentEnum],
        "sample_types": [s.value for s in SampleTypeEnum]
    }
    
    if tab == "overview":
        context["metrics"] = {
            "total_labs": db.execute(select(func.count(Lab.id))).scalar() or 0,
            "active_labs": db.execute(select(func.count(Lab.id)).where(Lab.is_active == True)).scalar() or 0,
            "total_master_tests": db.execute(select(func.count(MasterCatalogTest.id))).scalar() or 0,
            "total_users": db.execute(select(func.count(User.id))).scalar() or 0,
        }
    elif tab == "users":
        context["users"] = db.execute(select(User).order_by(User.created_at.desc()).limit(100)).scalars().all()
    elif tab == "labs":
        context["labs"] = db.execute(select(Lab).order_by(Lab.created_at.desc()).limit(100)).scalars().all()
    elif tab == "tests":
        tests = db.execute(
            select(MasterCatalogTest)
            .options(selectinload(MasterCatalogTest.parameters))
            .order_by(MasterCatalogTest.official_name)
            .limit(200)
        ).scalars().all()
        context["tests"] = tests
        context["test_parameter_json"] = {
            str(test.id): json.dumps(
                [
                    {
                        "name": parameter.name,
                        "unit": parameter.unit,
                        "reference_value": parameter.reference_value,
                        "reference_low": str(parameter.reference_low) if parameter.reference_low is not None else None,
                        "reference_high": str(parameter.reference_high) if parameter.reference_high is not None else None,
                        "value_type": parameter.value_type,
                        "is_required": parameter.is_required,
                        "display_order": parameter.display_order,
                    }
                    for parameter in test.parameters
                ]
            )
            for test in tests
        }

    return templates.TemplateResponse(request=request, name="admin_dashboard.html", context=context)


# ==========================================
# 3. INSTANT ACTION ENDPOINTS (AJAX)
# ==========================================
@router.post("/api/users/{user_id}/toggle-admin")
def toggle_user_admin(user_id: uuid.UUID, db: Session = Depends(get_db), admin_user: dict = Depends(require_admin_cookie)):
    if str(user_id) == admin_user.get("sub"):
        return JSONResponse(status_code=400, content={"error": "You cannot revoke your own admin privileges."})
        
    user = db.execute(select(User).where(User.id == user_id)).scalars().first()
    if not user: raise HTTPException(status_code=404)
    
    user.is_platform_admin = not user.is_platform_admin
    user.token_version += 1
    db.commit()
    return {"success": True, "new_status": user.is_platform_admin}

@router.post("/api/users/{user_id}/toggle-active")
def toggle_user_active(user_id: uuid.UUID, db: Session = Depends(get_db), admin_user: dict = Depends(require_admin_cookie)):
    if str(user_id) == admin_user.get("sub"):
        return JSONResponse(status_code=400, content={"error": "You cannot deactivate your own account."})
        
    user = db.execute(select(User).where(User.id == user_id)).scalars().first()
    if not user: raise HTTPException(status_code=404)
    
    user.is_active = not user.is_active
    user.token_version += 1
    db.commit()
    return {"success": True, "new_status": user.is_active}

@router.post("/api/labs/{lab_id}/toggle-active")
def toggle_lab_active(lab_id: uuid.UUID, db: Session = Depends(get_db), admin_user: dict = Depends(require_admin_cookie)):
    lab = db.execute(select(Lab).where(Lab.id == lab_id)).scalars().first()
    if not lab: raise HTTPException(status_code=404)
    
    lab.is_active = not lab.is_active
    db.commit()
    return {"success": True, "new_status": lab.is_active}


# ==========================================
# 4. MASTER CATALOG CRUD
# ==========================================
@router.post("/api/tests/create")
def create_master_test_ui(
    payload: AdminTestCreate, 
    db: Session = Depends(get_db), 
    admin_user: dict = Depends(require_admin_cookie)
):
    if payload.loinc_code:
        existing = db.execute(select(MasterCatalogTest).where(MasterCatalogTest.loinc_code == payload.loinc_code)).scalars().first()
        if existing:
            return JSONResponse(status_code=400, content={"error": f"LOINC Code '{payload.loinc_code}' is already in use."})
            
    new_test = MasterCatalogTest(
        **payload.model_dump(exclude={"parameters"})
    )
    set_master_test_parameters(
        new_test,
        payload.parameters,
        payload.pdf_result_fields,
    )
    db.add(new_test)
    
    try:
        db.commit()
        return {"success": True}
    except Exception as e:
        db.rollback()
        logger.error(f"Test creation failed: {e}")
        return JSONResponse(status_code=500, content={"error": "Database integrity error."})


@router.post("/api/tests/upload")
async def upload_master_tests_json(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin_user: dict = Depends(require_admin_cookie)
):
    """
    Bulk Upload with UPSERT (Update/Insert) logic.
    Updates prices/guidelines for existing tests, inserts new ones.
    """
    if not file.filename or not file.filename.lower().endswith(".json"):
        return JSONResponse(status_code=400, content={"error": "Invalid file type. Please upload a .json file."})

    try:
        contents = await file.read()
        data = json.loads(contents)
        
        if not isinstance(data, list):
            return JSONResponse(status_code=400, content={"error": "JSON structure must be an array (list) of tests."})

        added_count = 0
        updated_count = 0

        for index, item in enumerate(data, start=1):
            if not isinstance(item, dict):
                db.rollback()
                return JSONResponse(
                    status_code=400,
                    content={"error": f"Validation failed on test at position {index}: each test must be a JSON object."},
                )

            try:
                test_data = AdminTestCreate(**item)
            except Exception as e:
                db.rollback()
                return JSONResponse(status_code=400, content={"error": f"Validation failed on test '{item.get('official_name', 'Unknown')}': {str(e)}"})

            if test_data.loinc_code:
                existing = db.execute(
                    select(MasterCatalogTest).where(MasterCatalogTest.loinc_code == test_data.loinc_code)
                ).scalars().first()
                
                if existing:
                    # 🚀 FIX 3: True UPSERT Logic (Updates existing tests instead of skipping)
                    update_dict = test_data.model_dump(
                        exclude={"parameters", "pdf_result_fields"}
                    )
                    for key, value in update_dict.items():
                        setattr(existing, key, value)
                    if (
                        "parameters" in test_data.model_fields_set
                        or "pdf_result_fields" in test_data.model_fields_set
                    ):
                        set_master_test_parameters(
                            existing,
                            test_data.parameters,
                            test_data.pdf_result_fields,
                        )
                    updated_count += 1
                    continue

            # Insert as a brand new test
            new_test = MasterCatalogTest(
                **test_data.model_dump(exclude={"parameters"})
            )
            set_master_test_parameters(
                new_test,
                test_data.parameters,
                test_data.pdf_result_fields,
            )
            db.add(new_test)
            added_count += 1

        db.commit()
        return {"success": True, "added": added_count, "updated": updated_count}

    except json.JSONDecodeError:
        return JSONResponse(status_code=400, content={"error": "The uploaded file contains invalid JSON."})
    except Exception as e:
        db.rollback()
        logger.error(f"Bulk Upload failed: {e}")
        return JSONResponse(status_code=500, content={"error": "An internal database error occurred."})


@router.post("/api/tests/{test_id}/update")
def update_master_test_ui(
    test_id: uuid.UUID,
    payload: AdminTestUpdate,
    db: Session = Depends(get_db),
    admin_user: dict = Depends(require_admin_cookie)
):
    test = db.execute(select(MasterCatalogTest).where(MasterCatalogTest.id == test_id)).scalars().first()
    
    if not test:
        return JSONResponse(status_code=404, content={"error": "Test record not found."})

    if payload.loinc_code and payload.loinc_code != test.loinc_code:
        existing = db.execute(select(MasterCatalogTest).where(MasterCatalogTest.loinc_code == payload.loinc_code)).scalars().first()
        if existing:
            return JSONResponse(status_code=400, content={"error": f"LOINC Code '{payload.loinc_code}' is already assigned to another test."})

    update_data = payload.model_dump(
        exclude_unset=True,
        exclude={"parameters", "pdf_result_fields"},
    )
    for key, value in update_data.items():
        setattr(test, key, value)

    if (
        "parameters" in payload.model_fields_set
        or "pdf_result_fields" in payload.model_fields_set
    ):
        set_master_test_parameters(
            test,
            payload.parameters,
            payload.pdf_result_fields,
        )

    try:
        db.commit()
        return {"success": True}
    except Exception as e:
        db.rollback()
        logger.error(f"Test update failed: {e}")
        return JSONResponse(status_code=500, content={"error": "Failed to update record in database."})


@router.post("/api/tests/{test_id}/delete")
def delete_master_test_ui(
    test_id: uuid.UUID,
    db: Session = Depends(get_db),
    admin_user: dict = Depends(require_admin_cookie)
):
    test = db.execute(select(MasterCatalogTest).where(MasterCatalogTest.id == test_id)).scalars().first()
    
    if not test:
        return JSONResponse(status_code=404, content={"error": "Test record not found."})

    try:
        db.delete(test)
        db.commit()
        return {"success": True}
    except Exception as e:
        db.rollback()
        logger.warning(f"Failed deletion attempt on linked test {test_id}: {e}")
        return JSONResponse(
            status_code=400, 
            content={"error": "Cannot delete this test because tenant labs are actively using it in their local dictionaries."}
        )

@router.post("/api/tests/bulk-delete")
def bulk_delete_master_tests_ui(
    payload: BulkDeleteRequest,
    db: Session = Depends(get_db),
    admin_user: dict = Depends(require_admin_cookie)
):
    """
    AJAX endpoint for bulk deleting Master Catalog tests.
    Iterates safely so that tests actively used by tenant labs fail gracefully,
    allowing the rest of the batch to delete successfully.
    """
    deleted_count = 0
    failed_count = 0

    for test_id in payload.test_ids:
        test = db.execute(select(MasterCatalogTest).where(MasterCatalogTest.id == test_id)).scalars().first()
        if test:
            try:
                db.delete(test)
                db.commit() # Commit individually to isolate failures
                deleted_count += 1
            except Exception as e:
                db.rollback() # Roll back ONLY this single test if a lab is using it
                failed_count += 1
                logger.warning(f"Bulk Delete Skipped {test_id} (Likely in use by a lab): {e}")

    return {"success": True, "deleted": deleted_count, "failed": failed_count}