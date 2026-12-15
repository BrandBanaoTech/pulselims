import uuid

from sqlalchemy import CheckConstraint, Column, DateTime, Integer, String, Uuid
from sqlalchemy.sql import func

from ..core.database import Base


class AuthOTPChallenge(Base):
    __tablename__ = "auth_otp_challenges"
    __table_args__ = (
        CheckConstraint("attempts >= 0", name="ck_auth_otp_challenges_attempts_nonnegative"),
    )

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    token_hash = Column(String(64), nullable=False, unique=True, index=True)
    target_hash = Column(String(64), nullable=False, index=True)
    purpose = Column(String(40), nullable=False)
    otp_hash = Column(String(64), nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)
    attempts = Column(Integer, nullable=False, default=0, server_default="0")
    consumed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
