import json
import logging
from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from ..core.database import get_db

router = APIRouter(prefix="/health", tags=["System Health"])
logger = logging.getLogger(__name__)
ALEMBIC_CONFIG_PATH = Path(__file__).resolve().parents[2] / "alembic.ini"
ALEMBIC_HEAD_REVISION = ScriptDirectory.from_config(
    Config(str(ALEMBIC_CONFIG_PATH))
).get_current_head()


@router.get("", status_code=status.HTTP_200_OK)
def liveness():
    return {"status": "healthy", "service": "lab-management-api"}


@router.get("/ready", status_code=status.HTTP_200_OK)
def readiness(request: Request, db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        revisions = db.execute(
            text("SELECT version_num FROM alembic_version")
        ).scalars().all()
    except SQLAlchemyError as error:
        event = {
            "event": "readiness_database_check_failed",
            "request_id": getattr(request.state, "request_id", None),
            "error_type": type(error).__name__,
        }
        original_error = getattr(error, "orig", None)
        diagnostic = getattr(original_error, "diag", None)
        sqlstate = (
            getattr(original_error, "pgcode", None)
            or getattr(original_error, "sqlstate", None)
            or getattr(diagnostic, "sqlstate", None)
        )
        if sqlstate:
            event["database_sqlstate"] = sqlstate
        for field in ("schema_name", "table_name", "column_name"):
            value = getattr(diagnostic, field, None)
            if value:
                event[f"database_{field}"] = value
        logger.error(json.dumps(event, separators=(",", ":")), extra=event)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database schema is unavailable.",
        ) from error

    if revisions != [ALEMBIC_HEAD_REVISION]:
        event = {
            "event": "readiness_database_schema_out_of_date",
            "request_id": getattr(request.state, "request_id", None),
            "current_revisions": revisions,
            "expected_revision": ALEMBIC_HEAD_REVISION,
        }
        logger.error(json.dumps(event, separators=(",", ":")), extra=event)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database schema is not up to date.",
        )

    return {"status": "ready", "database": "connected"}