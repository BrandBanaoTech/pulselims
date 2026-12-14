import uuid

from sqlalchemy import (
    Boolean, Column, DateTime, String, Uuid, ForeignKey, Index, UniqueConstraint
)
from sqlalchemy.sql import func

from ..core.database import Base

class Doctor(Base):
    __tablename__ = "doctors"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)

    #----------------------------------------------------------
    # TENANT, LAB LINK
    #----------------------------------------------------------
    lab_id = Column(Uuid(as_uuid=True), ForeignKey("labs.id", ondelete="CASCADE"), nullable=False, index=True)

    name = Column(String(150), nullable=False)
    email = Column(String(255), nullable=True)
    phone = Column(String(20), nullable=True)
    registration_number = Column(String(100), nullable=True)
    clinic_name = Column(String(180), nullable=True)
    is_active = Column(Boolean, nullable=False, default=True, server_default="true")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), onupdate=func.now(), nullable=True)

    __table_args__ = (
        UniqueConstraint("lab_id", "email", name="uq_doctor_lab_email"),
        Index("ix_doctors_lab_name", "lab_id", "name"),
    )
