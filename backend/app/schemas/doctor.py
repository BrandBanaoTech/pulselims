from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, UUID4, field_validator


class DoctorCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    phone: Optional[str] = Field(None, min_length=7, max_length=20)
    registration_number: Optional[str] = Field(None, max_length=100)
    clinic_name: Optional[str] = Field(None, max_length=180)

    @field_validator("phone", "registration_number", "clinic_name", mode="before")
    @classmethod
    def normalize_optional_fields(cls, value):
        if isinstance(value, str):
            value = value.strip()
            return value or None
        return value


class DoctorUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=150)
    email: Optional[EmailStr] = None
    phone: Optional[str] = Field(None, min_length=7, max_length=20)
    registration_number: Optional[str] = Field(None, max_length=100)
    clinic_name: Optional[str] = Field(None, max_length=180)
    is_active: Optional[bool] = None


class DoctorResponse(BaseModel):
    id: UUID4
    name: str
    email: Optional[EmailStr] = None
    phone: Optional[str] = None
    registration_number: Optional[str] = None
    clinic_name: Optional[str] = None
    is_active: bool
    created_at: datetime
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)
