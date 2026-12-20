import uuid
from datetime import datetime, timedelta, timezone
from sqlalchemy import Column, String, Text, Integer, Date, Boolean, DateTime, ForeignKey, UniqueConstraint, Index, JSON, Uuid, Enum, Numeric
# from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from ..core.database import Base
from .testdictionary import DepartmentEnum, SampleTypeEnum

class Lab(Base):
    __tablename__ = "labs"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    name = Column(String(255), nullable=False)
    license_number = Column(String(100), nullable=True)
    support_email = Column(String(255), nullable=False)
    contact_phone = Column(String(20), nullable=False)
    timezone = Column(String(50), nullable=False, default="Asia/Kolkata")
    address = Column(JSON, nullable=False)
    
    # --- BRANDING & REPORT GENERATION FIELDS ---
    logo_url = Column(String(1024), nullable=True)
    website = Column(String(255), nullable=True)
    report_header_text = Column(String(500), nullable=True)
    report_footer_text = Column(Text, nullable=True)
    report_template_settings = Column(JSON, nullable=True, default=dict)
    
    # --- LEGAL COMPLIANCE FIELDS ---
    director_name = Column(String(150), nullable=True)
    director_signature_url = Column(String(1024), nullable=True)

    is_active = Column(Boolean, default=True, nullable=False)
    trial_started_at = Column(
        DateTime(timezone=True),
        nullable=True,
        default=lambda: datetime.now(timezone.utc),
    )
    trial_ends_at = Column(
        DateTime(timezone=True),
        nullable=True,
        default=lambda: datetime.now(timezone.utc) + timedelta(days=14),
    )
    owner_id = Column(
        Uuid(as_uuid=True), 
        ForeignKey("users.id", ondelete="RESTRICT", use_alter=True, name="fk_lab_owner_id"), 
        unique=True, 
        nullable=False,
        index=True
    )
    
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), onupdate=func.now(), nullable=True)

    # ==========================================
    # RELATIONSHIPS
    # ==========================================
    # Because we separated the files, SQLAlchemy uses the string "LabMembership" 
    # to find the model without needing to import it at the top, preventing circular imports!
    owner = relationship("User", back_populates="owned_labs", foreign_keys=[owner_id])
    staff = relationship("LabMembership", back_populates="lab", cascade="all, delete-orphan")
    tests = relationship("LabTest", back_populates="lab", cascade="all, delete-orphan")
    stats = relationship("DailyStats", back_populates="lab", cascade="all, delete-orphan")

    @property
    def last_stat(self):
        """Safely returns the last element, or None if empty."""
        return self.stats[-1] if self.stats else None


# ==========================================
# 3. LOCAL LAB DICTIONARY (Tenant-Scoped)
# ==========================================
class LabTest(Base):
    __tablename__ = "lab_tests"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    lab_id = Column(Uuid(as_uuid=True), ForeignKey("labs.id", ondelete="CASCADE"), nullable=False, index=True)
    
    master_test_id = Column(Uuid(as_uuid=True), ForeignKey("master_catalog_tests.id", ondelete="RESTRICT"), nullable=True)
    
    code = Column(String, nullable=False)
    name = Column(String, nullable=False)
    department = Column(Enum(DepartmentEnum, native_enum=False), nullable=False)
    sample_type = Column(Enum(SampleTypeEnum, native_enum=False), nullable=False)
    
    price = Column(Numeric(10, 2), nullable=False, default=0.00)
    
    tat = Column(String, nullable=False, default="24 Hrs")
    guidelines = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True, index=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    __table_args__ = (
        UniqueConstraint('lab_id', 'code', name='uix_lab_id_test_code'),
    )

    # Relationships
    master_test = relationship("MasterCatalogTest")
    parameter_overrides = relationship(
        "LabTestParameterOverride",
        back_populates="lab_test",
        cascade="all, delete-orphan",
    )
    
    # Optional: Add relationship back to the Lab model for easier ORM traversal
    lab = relationship("Lab", back_populates="tests")

    @property
    def loinc_code(self):
        return self.master_test.loinc_code if self.master_test else None

    @property
    def pdf_result_fields(self):
        return self.master_test.pdf_result_fields if self.master_test else []

    @property
    def parameters(self):
        if not self.master_test:
            return []

        overrides = {
            override.master_parameter_id: override
            for override in self.parameter_overrides
        }
        resolved = []
        for parameter in self.master_test.parameters:
            override = overrides.get(parameter.id)
            resolved.append(
                {
                    "id": parameter.id,
                    "master_parameter_id": parameter.id,
                    "name": parameter.name,
                    "unit": (
                        override.unit
                        if override and override.unit is not None
                        else parameter.unit
                    ),
                    "lab_unit": override.unit if override else None,
                    "reference_value": (
                        override.reference_value
                        if override and override.reference_value is not None
                        else parameter.reference_value
                    ),
                    "lab_reference_value": (
                        override.reference_value if override else None
                    ),
                    "reference_low": (
                        override.reference_low
                        if override and override.reference_low is not None
                        else parameter.reference_low
                    ),
                    "lab_reference_low": (
                        override.reference_low if override else None
                    ),
                    "reference_high": (
                        override.reference_high
                        if override and override.reference_high is not None
                        else parameter.reference_high
                    ),
                    "lab_reference_high": (
                        override.reference_high if override else None
                    ),
                    "is_active": override.is_active if override else True,
                    "value_type": parameter.value_type,
                    "is_required": parameter.is_required,
                    "display_order": parameter.display_order,
                }
            )
        return resolved


# class LabTestParameter(Base):
#     __tablename__ = "lab_test_parameters"

#     id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
#     lab_test_id = Column(Uuid(as_uuid=True), ForeignKey("lab_tests.id", ondelete="CASCADE"), nullable=False, index=True)
    
#     name = Column(String, nullable=False)
#     unit = Column(String, nullable=True)
#     reference_value = Column(String, nullable=True)
#     is_active = Column(Boolean, default=True, index=True)

#     created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
#     updated_at = Column(DateTime(timezone=True), onupdate=func.now())

#     # Relationships
#     lab_test = relationship("LabTest", back_populates="testparameters")


class DailyStats(Base):
    """
    High-performance daily counter for multi-tenant accession numbers.
    Ensures gapless, collision-free sequencing using row-level locks.
    """
    __tablename__ = "daily_stats"

    lab_id = Column(Uuid(as_uuid=True), ForeignKey("labs.id", ondelete="CASCADE"), primary_key=True)
    sequence_date = Column(Date, nullable=False, server_default=func.current_date())
    daily_value = Column(Integer, nullable=False, default=0)

    lab = relationship("Lab", back_populates="stats")

    @property
    def last_element(self):
        """Safely returns the last element, or None if empty."""
        return self.list[-1] if self.list else None