import json
import logging
import re
import sqlite3
import uuid
import uvicorn
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError, SQLAlchemyError
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from .core.rate_limit import limiter

from app.routers import auth, lab, templates, membership, reports, intake, user, testdictionary, adminui, doctors, health
from app.routers import billing, platform_admin
from .core.config import settings

logger = logging.getLogger(__name__)

app = FastAPI(
    title=settings.PROJECT_NAME,
    description=settings.DESCRIPTION,
    version=settings.VERSION,
    docs_url=settings.DOCS_URL if settings.DEBUG else None,
    redoc_url=settings.REDOC_URL if settings.DEBUG else None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.get_origins_list + [
        origin.strip()
        for origin in settings.ADMIN_PORTAL_ORIGINS.split(",")
        if origin.strip()
    ],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

# 🛡️ SECURITY: Register Rate Limiter
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


@app.middleware("http")
async def add_request_id(request: Request, call_next):
    request_id = uuid.uuid4().hex
    request.state.request_id = request_id
    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    return response


# ==========================================
# 2. GLOBAL EXCEPTION HANDLER
# ==========================================
@app.exception_handler(SQLAlchemyError)
async def sqlalchemy_exception_handler(request: Request, exc: SQLAlchemyError):
    """
    Prevents raw database errors from being sent to the client.
    Logs the error internally for the developer.
    """
    event = {
        "event": "database_request_failed",
        "request_id": getattr(request.state, "request_id", None),
        "route": getattr(request.scope.get("route"), "path", "unmatched"),
        "method": request.method,
        "error_type": type(exc).__name__,
    }
    original_error = getattr(exc, "orig", None)
    diagnostic = getattr(original_error, "diag", None)
    sqlstate = (
        getattr(original_error, "pgcode", None)
        or getattr(original_error, "sqlstate", None)
        or getattr(diagnostic, "sqlstate", None)
    )
    if sqlstate:
        event["database_sqlstate"] = sqlstate
    for field in ("schema_name", "table_name", "column_name", "constraint_name"):
        value = getattr(diagnostic, field, None)
        if value:
            event[f"database_{field}"] = value

    if isinstance(original_error, sqlite3.Error):
        event["database_error"] = str(original_error)[:500]
        error_code = getattr(original_error, "sqlite_errorcode", None)
        error_name = getattr(original_error, "sqlite_errorname", None)
        if error_code is not None:
            event["sqlite_errorcode"] = error_code
        if error_name is not None:
            event["sqlite_errorname"] = error_name
    elif original_error is not None and isinstance(exc, OperationalError):
        message = str(original_error)[:500]
        message = re.sub(
            r"(?i)(postgres(?:ql)?://[^:\s/@]+:)[^@\s/]+@",
            r"\1[REDACTED]@",
            message,
        )
        if message:
            event["database_error"] = message

    logger.error(json.dumps(event, separators=(",", ":")), extra=event)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "An internal database error occurred. Please contact support."},
    )


@app.exception_handler(Exception)
async def unexpected_exception_handler(request: Request, exc: Exception):
    request_id = getattr(request.state, "request_id", uuid.uuid4().hex)
    event = {
        "event": "unhandled_api_request",
        "request_id": request_id,
        "route": getattr(request.scope.get("route"), "path", "unmatched"),
        "method": request.method,
        "error_type": type(exc).__name__,
    }
    logger.error(json.dumps(event, separators=(",", ":")), extra=event)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "An unexpected error occurred.", "request_id": request_id},
        headers={"X-Request-ID": request_id},
    )


# ==========================================
# 3. REGISTER ROUTERS
# ==========================================
app.include_router(auth.router, prefix=f"{settings.API_V1_STR}", tags=["Authentication"])
app.include_router(lab.router, prefix=f"{settings.API_V1_STR}", tags=["Laboratories"])
app.include_router(templates.router, prefix=f"{settings.API_V1_STR}", tags=["Templates"])
app.include_router(testdictionary.router, prefix=f"{settings.API_V1_STR}", tags=["Test Dictionary"])
app.include_router(intake.router, prefix=f"{settings.API_V1_STR}",  tags=["Intakes & Orders"])
app.include_router(reports.router, prefix=f"{settings.API_V1_STR}", tags=["Reports"])
app.include_router(reports.PORTAL_ROUTER, prefix=f"{settings.API_V1_STR}")
app.include_router(doctors.router, prefix=f"{settings.API_V1_STR}")
app.include_router(membership.router, prefix=f"{settings.API_V1_STR}", tags=["Staff Management"])
app.include_router(membership.invitations_router, prefix=f"{settings.API_V1_STR}")
app.include_router(user.router,  prefix=f"{settings.API_V1_STR}", tags=["Users"])
app.include_router(adminui.router, tags=["Admin UI"])
app.include_router(billing.router, prefix=settings.API_V1_STR, tags=["Subscriptions"])
app.include_router(platform_admin.router, prefix=settings.API_V1_STR, tags=["Platform Billing Admin"])
app.include_router(health.router)

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=settings.DEBUG)