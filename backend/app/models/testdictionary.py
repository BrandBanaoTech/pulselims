import uuid
from enum import Enum as PyEnum
from datetime import datetime, timezone
from sqlalchemy import (
    Column, String, Text, Uuid, JSON, Boolean, ForeignKey, UniqueConstraint, Index,
    Enum,     Numeric, DateTime, Integer
)
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from ..core.database import Base

# ==========================================
# 1. STRICT CLINICAL ENUMS (ABDM/NABL Mapped)
# ==========================================
class DepartmentEnum(str, PyEnum):
    HEMATOLOGY = "Hematology"
    CLINICAL_BIOCHEMISTRY = "Clinical Biochemistry"
    ENDOCRINOLOGY = "Endocrinology"
    IMMUNOLOGY_SEROLOGY = "Immunology & Serology"
    CLINICAL_PATHOLOGY = "Clinical Pathology"
    MICROBIOLOGY = "Microbiology"
    HISTOPATHOLOGY_CYTOLOGY = "Histopathology & Cytology"
    TUMOR_MARKERS = "Tumor Markers"

class SampleTypeEnum(str, PyEnum):
    WHOLE_BLOOD_EDTA = "Whole Blood (EDTA)"
    SERUM_SST = "Serum (SST)"
    PLASMA_FLUORIDE = "Plasma (Fluoride)"
    PLASMA_CITRATE = "Plasma (Citrate)"
    URINE_MID_STREAM = "Urine (Mid-stream)"
    URINE_24_HRS = "Urine (24 Hrs)"
    STOOL = "Stool"
    SPUTUM = "Sputum"
    SEMEN = "Semen"
    TISSUE_SWAB = "Tissue/Swab"
    BODY_FLUID = "Body Fluid"
    CSF = "CSF"


# ==========================================
# 2. MASTER CATALOG (Global Reference)
# ==========================================
class MasterCatalogTest(Base):
    __tablename__ = "master_catalog_tests"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    loinc_code = Column(String, unique=True, index=True, nullable=True)
    official_name = Column(String, nullable=False, index=True)
    
    department = Column(Enum(DepartmentEnum, native_enum=False), nullable=False)
    sample_type = Column(Enum(SampleTypeEnum, native_enum=False), nullable=False)
    
    default_tat = Column(String, default="24 Hrs")
    default_price = Column(Numeric(10, 2), default=0.00)
    pdf_result_fields = Column(JSON, default=list) 
    clinical_guidelines = Column(Text, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    parameters = relationship(
        "MasterCatalogParameter",
        back_populates="master_test",
        cascade="all, delete-orphan",
        order_by="MasterCatalogParameter.display_order",
    )


class MasterCatalogParameter(Base):
    __tablename__ = "master_catalog_parameters"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    master_test_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("master_catalog_tests.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name = Column(String(150), nullable=False)
    unit = Column(String(50), nullable=True)
    reference_value = Column(String(100), nullable=True)
    reference_low = Column(Numeric(12, 4), nullable=True)
    reference_high = Column(Numeric(12, 4), nullable=True)
    value_type = Column(String(16), nullable=False, default="numeric")
    is_required = Column(Boolean, nullable=False, default=True)
    display_order = Column(Integer, nullable=False, default=0)

    master_test = relationship("MasterCatalogTest", back_populates="parameters")

    __table_args__ = (
        UniqueConstraint("master_test_id", "name", name="uq_master_parameter_name"),
        Index("ix_master_parameter_test_order", "master_test_id", "display_order"),
    )