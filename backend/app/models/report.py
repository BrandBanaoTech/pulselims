import uuid

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from ..core.database import Base


class LabTestParameterOverride(Base):
    __tablename__ = "lab_test_parameter_overrides"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    lab_test_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("lab_tests.id", ondelete="CASCADE"),
        nullable=False,
    )
    master_parameter_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("master_catalog_parameters.id", ondelete="CASCADE"),
        nullable=False,
    )
    unit = Column(String(50), nullable=True)
    reference_value = Column(String(100), nullable=True)
    reference_low = Column(Numeric(12, 4), nullable=True)
    reference_high = Column(Numeric(12, 4), nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)

    lab_test = relationship("LabTest", back_populates="parameter_overrides")
    master_parameter = relationship("MasterCatalogParameter")

    __table_args__ = (
        UniqueConstraint(
            "lab_test_id",
            "master_parameter_id",
            name="uq_lab_test_parameter_override",
        ),
        Index("ix_lab_test_parameter_overrides_test", "lab_test_id"),
    )


class LabReport(Base):
    __tablename__ = "lab_reports"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    lab_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("labs.id", ondelete="CASCADE"),
        nullable=False,
    )
    intake_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("intakes.id", ondelete="CASCADE"),
        nullable=False,
    )
    version_number = Column(Integer, nullable=False, default=1)
    amended_from_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("lab_reports.id", ondelete="RESTRICT"),
        nullable=True,
    )
    status = Column(String(16), nullable=False, default="draft")
    clinical_notes = Column(Text, nullable=True)
    created_by_id = Column(Uuid(as_uuid=True), ForeignKey("users.id"), nullable=False)
    updated_by_id = Column(Uuid(as_uuid=True), ForeignKey("users.id"), nullable=True)
    reviewed_by_id = Column(Uuid(as_uuid=True), ForeignKey("users.id"), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    approved_by_id = Column(Uuid(as_uuid=True), ForeignKey("users.id"), nullable=True)
    approved_at = Column(DateTime(timezone=True), nullable=True)
    released_by_id = Column(Uuid(as_uuid=True), ForeignKey("users.id"), nullable=True)
    released_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    updated_at = Column(DateTime(timezone=True), onupdate=func.now(), nullable=True)

    intake = relationship("Intake")
    lab = relationship("Lab")
    created_by = relationship("User", foreign_keys=[created_by_id])
    updated_by = relationship("User", foreign_keys=[updated_by_id])
    reviewed_by = relationship("User", foreign_keys=[reviewed_by_id])
    approved_by = relationship("User", foreign_keys=[approved_by_id])
    released_by = relationship("User", foreign_keys=[released_by_id])
    amended_from = relationship("LabReport", remote_side=[id], foreign_keys=[amended_from_id])
    results = relationship(
        "LabReportResult",
        back_populates="report",
        cascade="all, delete-orphan",
        order_by="LabReportResult.display_order",
    )
    audit_events = relationship(
        "ReportVersionEvent",
        cascade="all, delete-orphan",
        order_by="ReportVersionEvent.created_at",
    )

    __table_args__ = (
        CheckConstraint(
            "status IN ('draft', 'reviewed', 'approved', 'released')",
            name="ck_lab_report_status",
        ),
        UniqueConstraint("intake_id", "version_number", name="uq_lab_report_version"),
        Index("ix_lab_reports_lab_status", "lab_id", "status"),
    )


class ReportVersionEvent(Base):
    __tablename__ = "lab_report_version_events"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    report_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("lab_reports.id", ondelete="CASCADE"),
        nullable=False,
    )
    actor_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    actor_name = Column(String(255), nullable=False)
    action = Column(String(32), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    actor = relationship("User")

    __table_args__ = (
        Index("ix_lab_report_version_events_report", "report_id", "created_at"),
    )


class LabReportResult(Base):
    __tablename__ = "lab_report_results"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    report_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("lab_reports.id", ondelete="CASCADE"),
        nullable=False,
    )
    lab_test_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("lab_tests.id", ondelete="RESTRICT"),
        nullable=False,
    )
    master_parameter_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("master_catalog_parameters.id", ondelete="RESTRICT"),
        nullable=False,
    )
    parameter_name = Column(String(150), nullable=False)
    unit = Column(String(50), nullable=True)
    reference_value = Column(String(100), nullable=True)
    reference_low = Column(Numeric(12, 4), nullable=True)
    reference_high = Column(Numeric(12, 4), nullable=True)
    show_reference = Column(Boolean, nullable=False, default=True)
    is_active = Column(Boolean, nullable=False, default=True)
    value_type = Column(String(16), nullable=False)
    result_value = Column(Text, nullable=False, default="")
    flag = Column(String(16), nullable=False, default="")
    is_required = Column(Boolean, nullable=False, default=True)
    display_order = Column(Integer, nullable=False, default=0)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    report = relationship("LabReport", back_populates="results")
    lab_test = relationship("LabTest")
    master_parameter = relationship("MasterCatalogParameter")

    __table_args__ = (
        UniqueConstraint(
            "report_id",
            "lab_test_id",
            "master_parameter_id",
            name="uq_lab_report_parameter_result",
        ),
        Index("ix_lab_report_results_report", "report_id"),
    )
