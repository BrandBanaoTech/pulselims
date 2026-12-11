import uuid
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field, ConfigDict

class TemplateLayoutConfig(BaseModel):
    """Strongly typed layout & styling configuration for clinical printouts."""
    header_height_mm: int = Field(default=32, description="Height of the laboratory header in millimeters")
    footer_height_mm: int = Field(default=20, description="Height of the footer / signature zone")
    show_nabl_accreditation: bool = Field(default=True, description="Displays NABL/CAP accreditation badges")
    signature_mode: str = Field(default="digital_seal", description="digital_seal, dual_pathologist, or manual")
    
    # Styling variables
    primary_color: str = Field(default="#1e40af", description="Primary brand color hex code")
    secondary_color: str = Field(default="#4b5563", description="Secondary text color hex code")
    accent_color: str = Field(default="#059669", description="Accent highlight color hex code")
    header_layout: str = Field(default="left-aligned", description="Header alignment style")
    font_family: str = Field(default="Inter, sans-serif", description="Typographic family for PDF rendering")


class ReportTemplateResponse(BaseModel):
    """Complete multi-tenant clinical report template response model."""
    id: uuid.UUID
    lab_id: uuid.UUID
    name: str = Field(..., description="Template display name")
    code: str = Field(..., description="Internal code, e.g., PATH-BIO-01")
    department: str = Field(..., description="Clinical department name")
    is_default: bool = Field(default=False)
    layout_config: TemplateLayoutConfig  # 👈 Nested structured configuration
    created_at: datetime

    # Pydantic v2 configuration (compatible with SQLAlchemy models via from_attributes)
    model_config = ConfigDict(from_attributes=True)