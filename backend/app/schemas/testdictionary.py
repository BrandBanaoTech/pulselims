from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from typing import List, Literal, Optional
from uuid import UUID
from decimal import Decimal
from datetime import datetime

from ..models.testdictionary import DepartmentEnum, SampleTypeEnum

# ==========================================
# MASTER CATALOG SCHEMAS
# ==========================================
class MasterCatalogParameterInput(BaseModel):
    name: str = Field(..., min_length=1, max_length=150)
    unit: Optional[str] = Field(None, max_length=50)
    reference_value: Optional[str] = Field(None, max_length=100)
    reference_low: Optional[Decimal] = Field(None, max_digits=12, decimal_places=4)
    reference_high: Optional[Decimal] = Field(None, max_digits=12, decimal_places=4)
    value_type: Literal["numeric", "text"] = "numeric"
    is_required: bool = True
    display_order: int = Field(default=0, ge=0)

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Parameter name cannot be empty.")
        return normalized

    @field_validator("unit", "reference_value")
    @classmethod
    def normalize_optional_text(cls, value: Optional[str]) -> Optional[str]:
        return value.strip() if value else value

    @field_validator("reference_high")
    @classmethod
    def validate_ordered_interval(
        cls,
        value: Optional[Decimal],
        info,
    ) -> Optional[Decimal]:
        reference_low = info.data.get("reference_low")
        if value is not None and reference_low is not None and value < reference_low:
            raise ValueError("Reference high must be greater than or equal to reference low.")
        return value


class MasterCatalogParameterResponse(MasterCatalogParameterInput):
    id: UUID

    model_config = ConfigDict(from_attributes=True)


class LabParameterOverrideInput(BaseModel):
    master_parameter_id: UUID
    unit: Optional[str] = Field(None, max_length=50)
    reference_value: Optional[str] = Field(None, max_length=100)
    reference_low: Optional[Decimal] = Field(None, max_digits=12, decimal_places=4)
    reference_high: Optional[Decimal] = Field(None, max_digits=12, decimal_places=4)
    is_active: bool = True

    @field_validator("reference_high")
    @classmethod
    def validate_ordered_interval(
        cls,
        value: Optional[Decimal],
        info,
    ) -> Optional[Decimal]:
        reference_low = info.data.get("reference_low")
        if value is not None and reference_low is not None and value < reference_low:
            raise ValueError("Reference high must be greater than or equal to reference low.")
        return value


class LabTestParameterResponse(MasterCatalogParameterResponse):
    master_parameter_id: UUID
    is_active: bool = True
    lab_unit: Optional[str] = None
    lab_reference_value: Optional[str] = None
    lab_reference_low: Optional[Decimal] = None
    lab_reference_high: Optional[Decimal] = None


class MasterCatalogTestResponse(BaseModel):
    id: UUID
    loinc_code: Optional[str] = None
    official_name: str
    department: DepartmentEnum
    sample_type: SampleTypeEnum
    default_tat: str
    default_price: Decimal  # 💰 Upgraded to Decimal for financial precision
    pdf_result_fields: List[str]
    parameters: List[MasterCatalogParameterResponse] = Field(default_factory=list)
    clinical_guidelines: Optional[str] = None
    
    # ⏱️ Exposed audit trails for frontend UI
    created_at: datetime
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class MasterCatalogTestInput(BaseModel):
    loinc_code: Optional[str] = Field(None, max_length=50)
    official_name: str = Field(..., min_length=2, max_length=255)
    department: DepartmentEnum
    sample_type: SampleTypeEnum
    default_tat: str = Field(default="24 Hrs", min_length=1, max_length=100)
    default_price: Decimal = Field(..., ge=0, decimal_places=2)
    pdf_result_fields: List[str] = Field(default_factory=list, max_length=100)
    parameters: Optional[List[MasterCatalogParameterInput]] = Field(default=None, max_length=100)
    clinical_guidelines: Optional[str] = Field(None, max_length=10000)

    @field_validator("loinc_code", "official_name", "default_tat")
    @classmethod
    def normalize_required_or_optional_text(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        normalized = value.strip()
        return normalized or None

    @field_validator("pdf_result_fields")
    @classmethod
    def normalize_result_fields(cls, values: List[str]) -> List[str]:
        return [value.strip() for value in values if value.strip()]

    @model_validator(mode="after")
    def validate_catalog_fields(self):
        if not self.official_name or len(self.official_name) < 2:
            raise ValueError("Test name must contain at least two characters.")
        if not self.default_tat:
            raise ValueError("Turnaround time is required.")
        if self.parameters:
            names = [parameter.name.casefold() for parameter in self.parameters]
            if len(names) != len(set(names)):
                raise ValueError("Parameter names must be unique within a test.")
        return self


# ==========================================
# LAB TEST SCHEMAS
# ==========================================
class LabTestCreate(BaseModel):
    master_test_id: Optional[UUID] = Field(None, description="Link to Master Catalog for ABDM compliance")
    code: str = Field(..., min_length=2, max_length=20, description="Local lab test code (e.g., LFT-01)")
    name: str = Field(..., min_length=2, max_length=150, description="Local display name")
    department: DepartmentEnum
    sample_type: SampleTypeEnum
    
    # 💰 Strict Decimal validation (prevents inputs like 10.555)
    price: Decimal = Field(..., ge=0, decimal_places=2) 
    
    tat: str = Field(..., min_length=1, description="Turnaround Time (e.g., '24 Hrs')")
    guidelines: Optional[str] = None
    is_active: bool = True
    parameter_overrides: List[LabParameterOverrideInput] = Field(default_factory=list)

    @field_validator('code')
    @classmethod
    def sanitize_code(cls, v: str) -> str:
        """Forces billing codes to be UPPERCASE and removes internal spaces."""
        return v.strip().upper().replace(" ", "-")


class LabTestUpdate(BaseModel):
    code: Optional[str] = Field(None, min_length=2, max_length=20)
    name: Optional[str] = Field(None, min_length=2, max_length=150)
    price: Optional[Decimal] = Field(None, ge=0, decimal_places=2)
    tat: Optional[str] = Field(None, min_length=1)
    guidelines: Optional[str] = None
    is_active: Optional[bool] = None
    parameter_overrides: Optional[List[LabParameterOverrideInput]] = None

    @field_validator('code')
    @classmethod
    def sanitize_code(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            return v.strip().upper().replace(" ", "-")
        return v


class LabTestResponse(BaseModel):
    id: UUID
    lab_id: UUID
    master_test_id: Optional[UUID] = None
    loinc_code: Optional[str] = Field(default=None, description="Resolved from Master Catalog")
    code: str
    name: str
    department: DepartmentEnum
    sample_type: SampleTypeEnum
    price: Decimal
    tat: str
    guidelines: Optional[str] = None
    is_active: bool
    pdf_result_fields: List[str] = Field(default_factory=list, description="Resolved from Master Catalog")
    parameters: List[LabTestParameterResponse] = Field(default_factory=list)
    
    # ⏱️ Exposed audit trails for frontend UI
    created_at: datetime
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(
        from_attributes=True,
        str_strip_whitespace=True # Globally strips trailing spaces on string responses
    )