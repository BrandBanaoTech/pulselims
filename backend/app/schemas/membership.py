from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, UUID4, model_validator

from ..models.labmembership import MembershipStatus
from .auth import SanitizedMobile, StrongPassword


class LabRole(str, Enum):
    OWNER = "owner"
    ADMIN = "admin"
    REVIEWER = "reviewer"
    STAFF = "staff"


class StaffInviteRequest(BaseModel):
    email: EmailStr
    role: LabRole = LabRole.STAFF


class StaffInvitationAccept(BaseModel):
    email: EmailStr
    otp: str = Field(..., min_length=6, max_length=6, pattern=r"^\d{6}$")
    full_name: Optional[str] = Field(None, min_length=2, max_length=150)
    mobile: Optional[SanitizedMobile] = None
    password: Optional[StrongPassword] = None


class StaffUpdate(BaseModel):
    role: Optional[LabRole] = None
    status: Optional[MembershipStatus] = None

    @model_validator(mode="after")
    def require_update(self) -> "StaffUpdate":
        if self.role is None and self.status is None:
            raise ValueError("Provide a role or membership status to update.")
        return self


class StaffResponse(BaseModel):
    id: UUID4
    user_id: Optional[UUID4] = None
    email: EmailStr
    full_name: str
    role: str
    status: MembershipStatus
    created_at: datetime
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class StaffInviteResponse(BaseModel):
    message: str
    expires_in_minutes: int
    team_member_limit: int
    team_members_used: int


class StaffInvitationAcceptResponse(BaseModel):
    message: str


class MyInvitationResponse(BaseModel):
    id: UUID4
    lab_id: UUID4
    lab_name: str
    role: LabRole
    created_at: datetime
    expires_at: datetime


class MyInvitationAcceptResponse(BaseModel):
    message: str
    lab_id: UUID4
    lab_name: str


class LabAccessAuditResponse(BaseModel):
    id: UUID4
    action: str
    actor_name: Optional[str]
    target_name: Optional[str]
    details: dict
    created_at: datetime
