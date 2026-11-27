from datetime import datetime
from typing import Optional, Dict, Any
from uuid import UUID
from pydantic import BaseModel, Field, ConfigDict

class TemplateLayoutConfigSchema(BaseModel):
    header_height_mm: int = Field(32, ge=10, le=100)
    footer_height_mm: int = Field(20, ge=10, le=80)
    show_nabl_accreditation: bool = True
    signature_mode: str = Field("digital_seal", max_length=50)
    primary_color: str = Field("#1e40af", pattern=r"^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$")
    secondary_color: str = Field("#4b5563", pattern=r"^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$")
    accent_color: str = Field("#059669", pattern=r"^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$")
    header_layout: str = Field("left-aligned", max_length=50)
    font_family: str = Field("Inter, sans-serif", max_length=60)
    layout_variant: Optional[str] = Field("clinical_report", max_length=50)
    tax_display_mode: Optional[str] = Field(None, max_length=30)
    bank_details_visible: Optional[bool] = False

class TemplateLayoutConfigUpdate(BaseModel):
    header_height_mm: Optional[int] = Field(None, ge=10, le=100)
    footer_height_mm: Optional[int] = Field(None, ge=10, le=80)
    show_nabl_accreditation: Optional[bool] = None
    signature_mode: Optional[str] = Field(None, max_length=50)
    primary_color: Optional[str] = Field(None, pattern=r"^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$")
    secondary_color: Optional[str] = Field(None, pattern=r"^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$")
    accent_color: Optional[str] = Field(None, pattern=r"^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$")
    header_layout: Optional[str] = Field(None, max_length=50)
    font_family: Optional[str] = Field(None, max_length=60)
    layout_variant: Optional[str] = Field(None, max_length=50)
    tax_display_mode: Optional[str] = Field(None, max_length=30)
    bank_details_visible: Optional[bool] = None

class ReportTemplateBase(BaseModel):
    lab_id: UUID
    name: str = Field(..., max_length=150, description="Template human-readable name")
    code: str = Field(..., max_length=50, description="Unique system code identifier")
    department: str = Field(..., max_length=100, description="Lab department or category")
    is_default: bool = False
    layout_variant: Optional[str] = Field("clinical_report", max_length=50)
    layout_config: TemplateLayoutConfigSchema = Field(default_factory=TemplateLayoutConfigSchema)

class ReportTemplateCreate(ReportTemplateBase):
    pass

class ReportTemplateUpdate(BaseModel):
    lab_id: Optional[UUID] = None
    name: Optional[str] = Field(None, max_length=150)
    code: Optional[str] = Field(None, max_length=50)
    department: Optional[str] = Field(None, max_length=100)
    is_default: Optional[bool] = None
    layout_variant: Optional[str] = Field(None, max_length=50)
    layout_config: Optional[TemplateLayoutConfigUpdate] = None

class ReportTemplateResponse(ReportTemplateBase):
    id: UUID
    created_at: datetime
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


# from datetime import datetime
# from typing import Optional, Dict, Any
# from uuid import UUID
# from pydantic import BaseModel, Field, ConfigDict

# class ReportTemplateBase(BaseModel):
#     name: str = Field(..., max_length=150, description="Template human-readable name")
#     code: str = Field(..., max_length=50, description="Unique system code identifier")
#     header_height_mm: int = Field(32, ge=10, le=100)
#     footer_height_mm: int = Field(20, ge=10, le=80)
#     header_layout: str = Field(..., max_length=600)
#     primary_font_family: str = Field("Inter, sans-serif", max_length=60)
#     secondary_font_family: str = Field("Inter, sans-serif", max_length=60)
#     primary_color: str = Field(
#         "#1e40af", 
#         pattern=r"^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$"
#     )
#     secondary_color: str = Field(
#         "#4b5563", 
#         pattern=r"^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$"
#     )
#     accent_color: str = Field(
#         "#059669", 
#         pattern=r"^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$"
#     )
#     signature_mode: bool = False
#     is_active: bool = True
#     is_default: bool = False
#     accreditation_footer_text: Optional[str] = Field(None, max_length=500)
#     extra_config: Optional[Dict[str, Any]] = Field(default_factory=dict)

# class ReportTemplateCreate(ReportTemplateBase):
#     pass

# class ReportTemplateUpdate(BaseModel):
#     name: Optional[str] = Field(None, max_length=150)
#     code: Optional[str] = Field(None, max_length=50)
#     header_height_mm: Optional[int] = Field(None, ge=10, le=100)
#     footer_height_mm: Optional[int] = Field(None, ge=10, le=80)
#     header_layout: Optional[str] = Field(None, max_length=600)
#     primary_font_family: Optional[str] = Field(None, max_length=60)
#     secondary_font_family: Optional[str] = Field(None, max_length=60)
#     primary_color: str = Field(
#         "#1e40af", 
#         pattern=r"^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$"
#     )
#     secondary_color: str = Field(
#         "#4b5563", 
#         pattern=r"^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$"
#     )
#     accent_color: str = Field(
#         "#059669", 
#         pattern=r"^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$"
#     )
#     signature_mode: Optional[bool] = None
#     is_active: Optional[bool] = None
#     is_default: Optional[bool] = None
#     accreditation_footer_text: Optional[str] = Field(None, max_length=500)
#     extra_config: Optional[Dict[str, Any]] = None

# class ReportTemplateResponse(ReportTemplateBase):
#     id: UUID
#     created_by: Optional[UUID] = None
#     created_at: datetime
#     updated_at: Optional[datetime] = None

#     model_config = ConfigDict(from_attributes=True)

# # import uuid
# # from typing import Optional, Dict, Any
# # from pydantic import BaseModel, Field
# # from datetime import datetime

# # class ReportTemplateResponse(BaseModel):
# #     id: uuid.UUID
# #     lab_id: uuid.UUID
# #     name: str = Field(..., description="Template name, e.g., 'Standard Pathology Report'")
# #     code: str = Field(..., description="Internal code, e.g., 'PATH-STD-01'")
# #     department: str = Field(..., description="Department: Biochemistry, Hematology, etc.")
# #     is_default: bool = False
# #     layout_config: Dict[str, Any] = Field(default_factory=dict, description="JSON configuration for margins, headers, footers, and logo positioning")
# #     created_at: datetime

# #     class Config:
# #         from_attributes = True