import uuid

from sqlalchemy import (
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    Uuid,
)
from sqlalchemy.sql import func

from ..core.database import Base


class ReportShare(Base):
    __tablename__ = "report_shares"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    report_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("lab_reports.id", ondelete="CASCADE"),
        nullable=False,
    )
    intake_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("intakes.id", ondelete="CASCADE"),
        nullable=False,
    )
    lab_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("labs.id", ondelete="CASCADE"),
        nullable=False,
    )
    doctor_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("doctors.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_by_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    consented_by_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    recipient_type = Column(String(16), nullable=False)
    recipient_email = Column(String(255), nullable=False)
    recipient_name = Column(String(150), nullable=False)
    purpose = Column(String(16), nullable=False)
    token_hash = Column(String(64), nullable=False, unique=True)
    otp_hash = Column(String(64), nullable=False)
    otp_attempts = Column(Integer, nullable=False, default=0, server_default="0")
    otp_consumed_at = Column(DateTime(timezone=True), nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    consented_at = Column(DateTime(timezone=True), nullable=False)
    consent_version = Column(String(32), nullable=False)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    accessed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    __table_args__ = (
        Index("ix_report_shares_lab_created", "lab_id", "created_at"),
        Index("ix_report_shares_report_active", "report_id", "revoked_at"),
    )


class ReportReviewNote(Base):
    __tablename__ = "report_review_notes"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    share_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("report_shares.id", ondelete="CASCADE"),
        nullable=False,
    )
    message = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    __table_args__ = (
        Index("ix_report_review_notes_share_created", "share_id", "created_at"),
    )
