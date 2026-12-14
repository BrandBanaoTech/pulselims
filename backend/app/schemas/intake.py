from datetime import datetime, timezone
from decimal import Decimal
from enum import Enum
from typing import Optional, List
from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    UUID4,
    field_serializer,
    field_validator,
    model_validator,
)


def _serialize_as_utc(value: Optional[datetime]) -> Optional[datetime]:
    if value is None:
        return None
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value

# ==========================================
# 1. ENUMS
# ==========================================
class GenderEnum(str, Enum):
    MALE = "M"
    FEMALE = "F"
    OTHER = "Other"

class PriorityEnum(str, Enum):
    ROUTINE = "Routine"
    URGENT = "Urgent"
    STAT = "STAT"

class DiscountTypeEnum(str, Enum):
    PERCENTAGE = "percentage"
    FLAT = "flat"
    NONE = "none"

class PaymentMethodEnum(str, Enum):
    CASH = "Cash"
    UPI = "UPI"
    CARD = "Card"
    BANK_TRANSFER = "Net_Banking"
    INSURANCE = "Insurance"
    NONE = "none"

class PaymentStatusEnum(str, Enum):
    UNPAID = "Unpaid"
    PARTIAL = "Partial"
    PAID = "Paid"
    REFUNDED = "Refunded"

class IntakeStatusEnum(str, Enum):
    REGISTERED = "registered"
    SAMPLE_COLLECTED = "sample_collected"
    SAMPLE_RECEIVED = "sample_received"
    SAMPLE_REJECTED = "sample_rejected"
    PROCESSING = "processing"
    VERIFICATION = "verification"
    READY = "ready"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


# ==========================================
# 2. NESTED FRONTEND PAYLOADS
# ==========================================
class PatientPayload(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    age: int = Field(..., ge=0, le=120)
    gender: GenderEnum
    phone: str = Field(..., min_length=10, max_length=15, pattern=r"^\+?[0-9\-\s]+$")
    email: Optional[EmailStr] = None
    address: Optional[str] = Field(None, max_length=500)
    
    model_config = ConfigDict(str_strip_whitespace=True)


class ClinicalPayload(BaseModel):
    priority: PriorityEnum = Field(default=PriorityEnum.ROUTINE)
    doctor_reference: Optional[str] = Field(None, alias="doctor_refrence", max_length=150)
    doctor_id: Optional[UUID4] = None
    clinical_notes: Optional[str] = Field(None, max_length=1000)
    test_ids: List[UUID4] = Field(..., min_length=1)

    @field_validator('test_ids')
    def validate_unique_tests(cls, v):
        if len(v) != len(set(v)): raise ValueError("Duplicate tests are not allowed.")
        return v
        
    model_config = ConfigDict(populate_by_name=True, str_strip_whitespace=True)


class BillingPayload(BaseModel):
    payment_status: PaymentStatusEnum
    payment_method: PaymentMethodEnum
    discount_type: DiscountTypeEnum = Field(default=DiscountTypeEnum.NONE)
    discount_value: Decimal = Field(default=Decimal('0.00'), ge=0, max_digits=10, decimal_places=2)
    paid_amount: Optional[Decimal] = Field(default=Decimal('0.00'), ge=0, max_digits=10, decimal_places=2)

    @model_validator(mode='after')
    def validate_billing_logic(self) -> 'BillingPayload':
        if self.discount_type == DiscountTypeEnum.PERCENTAGE and self.discount_value > 100:
            raise ValueError("Percentage discounts cannot exceed 100%.")
        if self.discount_type == DiscountTypeEnum.NONE and self.discount_value > 0:
            raise ValueError("Discount value must be 0 if discount type is NONE.")
        if self.payment_status in [PaymentStatusEnum.PAID, PaymentStatusEnum.PARTIAL] and self.payment_method == PaymentMethodEnum.NONE:
            raise ValueError("Valid payment method required if status is PAID or PARTIAL.")
        return self


# ==========================================
# 3. ROOT SCHEMAS
# ==========================================
class IntakeCreate(BaseModel):
    """Payload received from the frontend."""
    patient: PatientPayload
    clinical: ClinicalPayload
    billing: BillingPayload


class IntakeUpdate(BaseModel):
    """Payload for updating status, collecting balance, or amending notes."""
    status: Optional[IntakeStatusEnum] = None
    rejection_reason: Optional[str] = Field(None, min_length=3, max_length=500)
    additional_payment: Optional[Decimal] = Field(None, gt=0, max_digits=10, decimal_places=2)
    payment_method: Optional[PaymentMethodEnum] = None
    patient_name: Optional[str] = Field(None, min_length=2, max_length=150)
    patient_phone: Optional[str] = Field(None, min_length=10, max_length=15, pattern=r"^\+?[0-9\-\s]+$")
    patient_age: Optional[int] = Field(None, ge=0, le=120)
    patient_gender: Optional[GenderEnum] = None
    patient_address: Optional[str] = Field(None, max_length=500)
    referring_doctor_id: Optional[UUID4] = None
    clinical_notes: Optional[str] = Field(None, max_length=1000)
    priority: Optional[PriorityEnum] = None
    test_ids: Optional[List[UUID4]] = Field(None, min_length=1)
    tests: Optional[List[str]] = Field(None, max_length=30)
    billing: Optional[BillingPayload] = None
    patient_email: Optional[EmailStr] = None

    model_config = ConfigDict(str_strip_whitespace=True)

    # referring_doctor: Optional[str] = Field(None, max_length=150)
    # clinical_notes: Optional[str] = Field(None, max_length=1000)
    # sample_type: Optional[str] = Field(None, max_length=100)
    # priority: Optional[PriorityEnum] = None
    # payment_method: Optional[PaymentMethodEnum] = None
    # clinical: Optional[ClinicalPayload] = None
    
    # Note: Patient demographics and financials are excluded here 
    # to prevent tampering with historical snapshots and ledger accounts.

    # sample_collection_date: Optional[datetime] = None
    # clinical_notes: Optional[str] = Field(None, max_length=1000)
    
    # additional_payment: Optional[Decimal] = Field(None, ge=0, max_digits=10, decimal_places=2)

    # model_config = ConfigDict(str_strip_whitespace=True)


class IntakeResponse(BaseModel):
    """Full flat data returned to the frontend."""
    id: UUID4
    lab_id: UUID4
    accession_number: str
    
    # Patient Data (Embedded)
    patient_name: str
    patient_phone: str
    patient_email: Optional[EmailStr] = None
    patient_age: int
    patient_gender: GenderEnum
    patient_address: Optional[str] = None
    
    # Clinical Data
    priority: PriorityEnum
    referring_doctor: Optional[str] = None
    referring_doctor_id: Optional[UUID4] = None
    clinical_notes: Optional[str] = None
    test_ids: List[UUID4]
    tests: List[str] = None
    
    # Workflow
    status: IntakeStatusEnum
    intake_date: datetime
    sample_collection_date: Optional[datetime] = None
    sample_received_at: Optional[datetime] = None
    processing_started_at: Optional[datetime] = None
    verification_started_at: Optional[datetime] = None
    ready_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    cancelled_at: Optional[datetime] = None
    report_released_at: Optional[datetime] = None
    turnaround_due_at: Optional[datetime] = None
    rejection_reason: Optional[str] = None
    updated_at: Optional[datetime] = None
    
    # Financials
    payment_status: PaymentStatusEnum
    payment_method: PaymentMethodEnum
    discount_type: DiscountTypeEnum
    discount_value: Decimal
    gross_amount: Decimal
    discount_amount: Decimal
    net_amount: Decimal
    paid_amount: Decimal
    balance_due: Decimal 

    model_config = ConfigDict(from_attributes=True)

    @field_serializer(
        "intake_date",
        "sample_collection_date",
        "sample_received_at",
        "processing_started_at",
        "verification_started_at",
        "ready_at",
        "completed_at",
        "cancelled_at",
        "report_released_at",
        "turnaround_due_at",
        "updated_at",
        when_used="json",
    )
    def serialize_workflow_datetimes(self, value: Optional[datetime]):
        return _serialize_as_utc(value)


class SpecimenEventResponse(BaseModel):
    id: UUID4
    actor_name: str
    action: str
    from_status: Optional[str] = None
    to_status: str
    reason: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @field_serializer("created_at", when_used="json")
    def serialize_created_at(self, value: datetime):
        return _serialize_as_utc(value)


class PaymentCollectionResponse(BaseModel):
    id: UUID4
    intake_id: UUID4
    amount: Decimal
    payment_method: PaymentMethodEnum
    collector_name: Optional[str] = None
    created_at: datetime

    @field_serializer("created_at", when_used="json")
    def serialize_created_at(self, value: datetime):
        return _serialize_as_utc(value)


class IntakeHistoryItem(BaseModel):
    intake: IntakeResponse
    released_at: Optional[datetime] = None
    report_version_number: Optional[int] = None

    @field_serializer("released_at", when_used="json")
    def serialize_released_at(self, value: Optional[datetime]):
        return _serialize_as_utc(value)


class IntakeHistoryResponse(BaseModel):
    items: List[IntakeHistoryItem]
    total: int
    limit: int
    offset: int