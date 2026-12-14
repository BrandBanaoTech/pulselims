import json
import logging
import uuid

from fastapi import Depends, FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from .core.config import settings
from .core.database import get_db
from .core.rate_limit import limiter
from .routers.reports import PORTAL_ROUTER


logger = logging.getLogger(__name__)
app = FastAPI(
    title="PulseLIMS Patient Portal API",
    description="Dedicated API for patient report access.",
    version=settings.VERSION,
    docs_url=None,
    redoc_url=None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.get_origins_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Accept", "Authorization", "Content-Type"],
    expose_headers=["Retry-After"],
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


@app.middleware("http")
async def add_request_id(request: Request, call_next):
    request_id = uuid.uuid4().hex
    request.state.request_id = request_id
    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    return response


@app.exception_handler(SQLAlchemyError)
async def database_exception_handler(request: Request, exc: SQLAlchemyError):
    event = {
        "event": "patient_portal_database_request_failed",
        "request_id": getattr(request.state, "request_id", None),
        "route": getattr(request.scope.get("route"), "path", "unmatched"),
        "method": request.method,
        "error_type": type(exc).__name__,
    }
    logger.error(json.dumps(event, separators=(",", ":")), extra=event)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "detail": "An internal database error occurred. Please contact support.",
            "request_id": event["request_id"],
        },
        headers={"X-Request-ID": event["request_id"] or ""},
    )


@app.get("/health", tags=["System Health"])
def liveness():
    return {"status": "healthy", "service": "patient-portal-api"}


@app.get("/health/ready", tags=["System Health"])
def readiness(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {"status": "ready", "database": "connected"}


app.include_router(PORTAL_ROUTER, prefix=settings.API_V1_STR)
