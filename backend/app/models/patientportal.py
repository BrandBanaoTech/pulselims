import uuid

from sqlalchemy import Column, DateTime, Integer, String, Uuid, Index
from sqlalchemy.sql import func

from ..core.database import Base


class PatientPortalChallenge(Base):
    __tablename__ = "patient_portal_challenges"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = Column(String(255), nullable=False, index=True)
    otp_hash = Column(String(64), nullable=False)
    otp_attempts = Column(Integer, nullable=False, default=0, server_default="0")
    expires_at = Column(DateTime(timezone=True), nullable=False)
    consumed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    __table_args__ = (
        Index("ix_patient_portal_challenge_email_created", "email", "created_at"),
    )


class PatientPortalAccessSession(Base):
    __tablename__ = "patient_portal_sessions"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = Column(String(255), nullable=False, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    __table_args__ = (
        Index("ix_patient_portal_sessions_email_created", "email", "created_at"),
    )
