import uuid

from sqlalchemy import Column, DateTime, ForeignKey, Index, UniqueConstraint, Uuid
from sqlalchemy.sql import func

from ..core.database import Base


class ReportReviewPresence(Base):
    __tablename__ = "report_review_presence"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    lab_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("labs.id", ondelete="CASCADE"),
        nullable=False,
    )
    report_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("lab_reports.id", ondelete="CASCADE"),
        nullable=False,
    )
    user_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    session_id = Column(Uuid(as_uuid=True), nullable=False)
    last_seen_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    __table_args__ = (
        UniqueConstraint(
            "report_id",
            "user_id",
            "session_id",
            name="uq_report_review_presence_session",
        ),
        Index(
            "ix_report_review_presence_active",
            "lab_id",
            "report_id",
            "last_seen_at",
        ),
    )
