from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import BaseModel, EmailStr, Field, UUID4


class ReportRecipientType(str, Enum):
    PATIENT = "patient"
    DOCTOR = "doctor"


class CreateReportShare(BaseModel):
    recipient_type: ReportRecipientType
    doctor_id: Optional[UUID4] = None
    recipient_email: Optional[EmailStr] = None
    patient_consent_confirmed: bool = False


class CreateReportShareResponse(BaseModel):
    message: str
    secure_url: str
    recipient_email: EmailStr
    recipient_phone: Optional[str] = None
    expires_at: datetime
    whatsapp_message: str


class VerifyReportShare(BaseModel):
    token: str = Field(..., min_length=32, max_length=128)
    code: str = Field(..., min_length=6, max_length=6, pattern=r"^\d{6}$")


class ReportShareAccessToken(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in_minutes: int
    purpose: str


class ReportReviewSummary(BaseModel):
    id: UUID4
    message: str
    created_at: datetime


class ReportShareSummary(BaseModel):
    id: UUID4
    recipient_type: str
    recipient_name: str
    recipient_email: EmailStr
    purpose: str
    created_at: datetime
    expires_at: datetime
    accessed_at: Optional[datetime] = None
    revoked_at: Optional[datetime] = None
    review_notes: list[ReportReviewSummary] = Field(default_factory=list)


class SubmitReportReview(BaseModel):
    message: str = Field(..., min_length=3, max_length=3000)


class ReportVerificationResponse(BaseModel):
    valid: bool
    lab_name: Optional[str] = None
    version_number: Optional[int] = None
    released_at: Optional[datetime] = None


class PatientPortalLoginRequest(BaseModel):
    email: EmailStr


class PatientPortalLoginVerify(BaseModel):
    email: EmailStr
    code: str = Field(..., min_length=6, max_length=6, pattern=r"^\d{6}$")


class PatientPortalLoginResponse(BaseModel):
    message: str


class PatientPortalSession(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in_minutes: int
