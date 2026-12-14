import json
import logging

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from ..core.database import get_db

router = APIRouter(prefix="/health", tags=["System Health"])
logger = logging.getLogger(__name__)


@router.get("", status_code=status.HTTP_200_OK)
def liveness():
    return {"status": "healthy", "service": "lab-management-api"}


@router.get("/ready", status_code=status.HTTP_200_OK)
def readiness(request: Request, db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError as error:
        event = {
            "event": "readiness_database_check_failed",
            "request_id": getattr(request.state, "request_id", None),
            "error_type": type(error).__name__,
        }
        logger.error(json.dumps(event, separators=(",", ":")), extra=event)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database is unavailable.",
        ) from error

    return {"status": "ready", "database": "connected"}