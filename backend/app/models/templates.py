import uuid
from sqlalchemy import Column, String, DateTime, Boolean, ForeignKey, Integer, JSON, func, Uuid
from sqlalchemy.orm import relationship
from ..core.database import Base

class ReportTemplate(Base):
    __tablename__ = "report_templates"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    
    name = Column(String(150), nullable=False, unique=True)
    code = Column(String(50), nullable=False, unique=True, index=True)
    
    # Layout & Margins (in millimeters for precise PDF generation via Next.js/Tailwind print CSS)
    header_height_mm = Column(Integer, nullable=False, default=32)
    footer_height_mm = Column(Integer, nullable=False, default=20)
    header_layout = Column(String(600), nullable=False, default="flex-row justify-between items-start text-left")
    
    # Typography
    primary_font_family = Column(String(60), nullable=False, default="Inter, sans-serif")
    secondary_font_family = Column(String(60), nullable=False, default="Inter, sans-serif")

    # Theming / Color Codes (Hex)
    primary_color = Column(String(30), nullable=False, default="#1e40af")
    secondary_color = Column(String(30), nullable=False, default="#4b5563")
    accent_color = Column(String(30), nullable=False, default="#059669")

    # Compliance & Pathology Features
    signature_mode = Column(Boolean, default=False, nullable=False) # Digital pathologist signature block toggle
    is_active = Column(Boolean, default=True, nullable=False)
    is_default = Column(Boolean, default=False, nullable=False) # Fallback template for lab branches
    
    # Accreditation info for NABL / CAP compliance notes printed on headers/footers
    accreditation_footer_text = Column(String(500), nullable=True, default="Accredited by NABL & ISO 15189:2022")
    
    # Flexible extension payload for dynamic custom fields (watermarks, lab logo config, margins)
    extra_config = Column(JSON, nullable=True, default=dict)

    # Audit Fields
    created_by = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), onupdate=func.now(), nullable=True)
# import uuid
# from datetime import datetime
# from sqlalchemy import (
#     Column, String, DateTime, Enum, ForeignKey, Boolean, 
#     Index, JSON, Numeric, Integer, UniqueConstraint, select, func, event, Uuid
# )


# from ..core.database import Base 

# class ReportTemplates(Base):
#     __tablename__ = "reporttemplates"

#     id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    
#     name = Column(String(150), nullable=False)
#     code = Column(String(), nullable=False)
#     # department = 

#     header_hight_mm = Column(Integer, nullable=False, default=32)
#     footer_hihgt_mm = Column(Integer, nullable=False, default=20)

#     header_layout = Column(String(600), nullable=False, default="flex-row justify-between items-start text-left")

#     # font
#     primary_font_faimly = Column(String(60), nullable=False, default="Inter, sans-serif")
#     secondry_font_faimly = Column(String(60), nullable=False, default="Inter, sans-serif")

#     # color
#     primary_color = Column(String(30), nullable=False, default="#1e40af")
#     secondry_color = Column(String(30), nullable=False, default="#4b5563")
#     accent_color = Column(String(30), nullable=False, default="#059669")

#     signature_mode = Column(Boolean, default=False, nullable=False)

#     is_active = Column(Boolean, default=False, nullable=False)

#     created_by = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
#     created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
#     updated_at = Column(DateTime(timezone=True), onupdate=func.now(), nullable=True)

