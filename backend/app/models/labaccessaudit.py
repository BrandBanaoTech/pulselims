import uuid

from sqlalchemy import Column, DateTime, ForeignKey, Index, JSON, String, Uuid
from sqlalchemy.sql import func

from ..core.database import Base


class LabAccessAuditLog(Base):
    __tablename__ = "lab_access_audit_logs"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    lab_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("labs.id", ondelete="CASCADE"),
        nullable=False,
    )
    actor_user_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    target_user_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    action = Column(String(64), nullable=False)
    details = Column(JSON, nullable=False, default=dict, server_default="{}")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    __table_args__ = (
        Index("ix_lab_access_audit_lab_created", "lab_id", "created_at"),
    )
