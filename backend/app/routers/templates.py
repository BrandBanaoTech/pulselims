# from typing import List
# from uuid import UUID
# from fastapi import APIRouter, Depends, HTTPException, status
# from sqlalchemy.ext.asyncio import AsyncSession
# from sqlalchemy import select

# from ...core.database import get_db  # Replace with your actual session dependency path
# from ...models.report_template import ReportTemplate
# from ...schemas.report_template import (
#     ReportTemplateCreate,
#     ReportTemplateUpdate,
#     ReportTemplateResponse
# )

# router = APIRouter(prefix="/report-templates", tags=["Pathology Report Templates"])

# @router.post("/", response_model=ReportTemplateResponse, status_code=status.HTTP_201_CREATED)
# async def create_report_template(
#     payload: ReportTemplateCreate,
#     db: AsyncSession = Depends(get_db)
# ):
#     """Create a new diagnostic report layout template."""
#     # Check if code or name already exists
#     existing = await db.execute(
#         select(ReportTemplate).where(
#             (ReportTemplate.code == payload.code) | (ReportTemplate.name == payload.name)
#         )
#     )
#     if existing.scalars().first():
#         raise HTTPException(
#             status_code=status.HTTP_400_BAD_REQUEST,
#             detail="A template with this code or name already exists."
#         )

#     # If new template is marked default, unset other defaults
#     if payload.is_default:
#         all_templates = await db.execute(select(ReportTemplate).where(ReportTemplate.is_default == True))
#         for t in all_templates.scalars().all():
#             t.is_default = False

#     new_template = ReportTemplate(**payload.model_dump())
#     db.add(new_template)
#     await db.commit()
#     await db.refresh(new_template)
#     return new_template

# @router.get("/", response_model=List[ReportTemplateResponse])
# async def list_report_templates(
#     skip: int = 0,
#     limit: int = 100,
#     active_only: bool = False,
#     db: AsyncSession = Depends(get_db)
# ):
#     """Retrieve all report and invoice layout templates for the lab frontend picker."""
#     query = select(ReportTemplate).offset(skip).limit(limit)
#     if active_only:
#         query = query.where(ReportTemplate.is_active == True)
        
#     result = await db.execute(query)
#     return result.scalars().all()

# @router.get("/{template_id}", response_model=ReportTemplateResponse)
# async def get_report_template(
#     template_id: UUID,
#     db: AsyncSession = Depends(get_db)
# ):
#     """Fetch specific report layout template configuration by ID."""
#     result = await db.execute(select(ReportTemplate).where(ReportTemplate.id == template_id))
#     template = result.scalars().first()
#     if not template:
#         raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found.")
#     return template

# @router.put("/{template_id}", response_model=ReportTemplateResponse)
# async def update_report_template(
#     template_id: UUID,
#     payload: ReportTemplateUpdate,
#     db: AsyncSession = Depends(get_db)
# ):
#     """Update existing pathology lab report parameters."""
#     result = await db.execute(select(ReportTemplate).where(ReportTemplate.id == template_id))
#     template = result.scalars().first()
#     if not template:
#         raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found.")

#     update_data = payload.model_dump(exclude_unset=True)
    
#     if update_data.get("is_default"):
#         all_templates = await db.execute(select(ReportTemplate).where(ReportTemplate.is_default == True))
#         for t in all_templates.scalars().all():
#             t.is_default = False

#     for key, value in update_data.items():
#         setattr(template, key, value)

#     await db.commit()
#     await db.refresh(template)
#     return template

# @router.delete("/{template_id}", status_code=status.HTTP_204_NO_CONTENT)
# async def delete_report_template(
#     template_id: UUID,
#     db: AsyncSession = Depends(get_db)
# ):
#     """Permanently delete a template."""
#     result = await db.execute(select(ReportTemplate).where(ReportTemplate.id == template_id))
#     template = result.scalars().first()
#     if not template:
#         raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found.")

#     await db.delete(template)
#     await db.commit()
#     return None


import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from ..api.deps import get_current_active_user, require_lab_permission
from ..models.user import User
from ..schemas.auth import TokenPayload
from ..schemas.reportdirectory import ReportTemplateResponse

router = APIRouter(prefix = "/templates")

@router.get("", response_model=list[ReportTemplateResponse], status_code=status.HTTP_200_OK)
def get_report_templates(
    current_user: User = Depends(get_current_active_user),
    _token_payload: TokenPayload = Depends(require_lab_permission("read_lab_settings")),
):
    if not current_user.default_lab_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No active laboratory workspace is assigned.",
        )

    lab_id = str(current_user.default_lab_id)
    templates = [
  {
    "id": "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
    "lab_id": "b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22",
    "name": "Comprehensive Biochemistry Report",
    "code": "PATH-BIO-01",
    "department": "Biochemistry",
    "is_default": True,
    "layout_config": {
      "layout_variant": "clinical_report",
      "header_height_mm": 32,
      "footer_height_mm": 20,
      "show_nabl_accreditation": True,
      "signature_mode": "digital_seal",
      "primary_color": "#1e40af",
      "secondary_color": "#4b5563",
      "accent_color": "#059669",
      "header_layout": "left-aligned",
      "font_family": "Inter, sans-serif"
    },
    "created_at": "2026-10-12T04:10:21.335819Z"
  },
  {
    "id": "c2ffd888-1a2b-4fc6-99ee-11ccbb445566",
    "lab_id": "b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22",
    "name": "Advanced Hematology & Cell Counter Layout",
    "code": "PATH-HEM-02",
    "department": "Hematology",
    "is_default": False,
    "layout_config": {
      "layout_variant": "clinical_report",
      "header_height_mm": 32,
      "footer_height_mm": 20,
      "show_nabl_accreditation": True,
      "signature_mode": "dual_pathologist",
      "primary_color": "#991b1b",
      "secondary_color": "#374151",
      "accent_color": "#dc2626",
      "header_layout": "split",
      "font_family": "Inter, sans-serif"
    },
    "created_at": "2026-10-12T04:10:21.335844Z"
  },
  {
    "id": "f44aa777-3c4d-4ee1-bb88-99eeff112233",
    "lab_id": "b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22",
    "name": "Microbiology Culture & Sensitivity Table",
    "code": "PATH-MIC-03",
    "department": "Microbiology",
    "is_default": False,
    "layout_config": {
      "layout_variant": "clinical_report",
      "header_height_mm": 35,
      "footer_height_mm": 25,
      "show_nabl_accreditation": True,
      "signature_mode": "single_microbiologist",
      "primary_color": "#065f46",
      "secondary_color": "#4b5563",
      "accent_color": "#10b981",
      "header_layout": "centered",
      "font_family": "Roboto, sans-serif"
    },
    "created_at": "2026-10-12T04:10:21.335857Z"
  },
  {
    "id": "d88bb111-2c3d-4aa5-b77a-22bb33cc4455",
    "lab_id": "b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22",
    "name": "Histopathology Narrative & Microscopic Detail",
    "code": "PATH-HIS-04",
    "department": "Histopathology",
    "is_default": False,
    "layout_config": {
      "layout_variant": "clinical_report",
      "header_height_mm": 30,
      "footer_height_mm": 22,
      "show_nabl_accreditation": True,
      "signature_mode": "dual_pathologist",
      "primary_color": "#581c87",
      "secondary_color": "#475569",
      "accent_color": "#7e22ce",
      "header_layout": "left-aligned",
      "font_family": "Georgia, serif"
    },
    "created_at": "2026-10-12T04:12:00.120450Z"
  },
  {
    "id": "e99cc222-3d4e-5bb6-c88b-33cc44dd5566",
    "lab_id": "b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22",
    "name": "Molecular Diagnostics & RT-PCR Assay Layout",
    "code": "PATH-MOL-05",
    "department": "Molecular Diagnostics",
    "is_default": False,
    "layout_config": {
      "layout_variant": "clinical_report",
      "header_height_mm": 28,
      "footer_height_mm": 18,
      "show_nabl_accreditation": True,
      "signature_mode": "digital_seal",
      "primary_color": "#0f766e",
      "secondary_color": "#334155",
      "accent_color": "#14b8a6",
      "header_layout": "split",
      "font_family": "Inter, sans-serif"
    },
    "created_at": "2026-10-12T04:14:10.981200Z"
  },
  {
    "id": "f77cc888-4a5e-4bb2-99cc-11bb22cc3344",
    "lab_id": "b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22",
    "name": "Standard Outpatient Tax Invoice & Receipt",
    "code": "PATH-INV-STD-01",
    "department": "Billing & Accounts",
    "is_default": True,
    "layout_config": {
      "layout_variant": "standard_invoice",
      "header_height_mm": 32,
      "footer_height_mm": 20,
      "show_nabl_accreditation": True,
      "signature_mode": "digital_seal",
      "primary_color": "#1e40af",
      "secondary_color": "#4b5563",
      "accent_color": "#059669",
      "header_layout": "left-aligned",
      "font_family": "Inter, sans-serif",
      "tax_display_mode": "itemized",
      "bank_details_visible": True
    },
    "created_at": "2026-10-12T04:20:00.123456Z"
  },
  {
    "id": "a88dd999-5b6f-5cc3-aaee-22cc33dd4455",
    "lab_id": "b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22",
    "name": "Executive Corporate Billing & B2B Invoice",
    "code": "PATH-INV-CORP-02",
    "department": "Corporate Billing",
    "is_default": False,
    "layout_config": {
      "layout_variant": "sidebar_invoice",
      "header_height_mm": 45,
      "footer_height_mm": 22,
      "show_nabl_accreditation": True,
      "signature_mode": "dual_pathologist",
      "primary_color": "#1e293b",
      "secondary_color": "#d97706",
      "accent_color": "#059669",
      "header_layout": "sidebar-left",
      "font_family": "Inter, sans-serif",
      "tax_display_mode": "summary",
      "bank_details_visible": True
    },
    "created_at": "2026-10-12T04:25:10.654321Z"
  }
    ]
    return [{**template, "lab_id": lab_id} for template in templates]
#     return [
#   {
#     "id": "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
#     "lab_id": "b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22",
#     "name": "Comprehensive Biochemistry Report",
#     "code": "PATH-BIO-01",
#     "department": "Biochemistry",
#     "is_default": True,
#     "layout_config": {
#       "header_height_mm": 32,
#       "footer_height_mm": 20,
#       "show_nabl_accreditation": True,
#       "signature_mode": "digital_seal",
#       "primary_color": "#1e40af",
#       "secondary_color": "#4b5563",
#       "accent_color": "#059669",
#       "header_layout": "left-aligned",
#       "font_family": "Inter, sans-serif"
#     },
#     "created_at": "2026-10-12T04:10:21.335819Z"
#   },
#   {
#     "id": "c2ffd888-1a2b-4fc6-99ee-11ccbb445566",
#     "lab_id": "b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22",
#     "name": "Advanced Hematology & Cell Counter Layout",
#     "code": "PATH-HEM-02",
#     "department": "Hematology",
#     "is_default": False,
#     "layout_config": {
#       "header_height_mm": 32,
#       "footer_height_mm": 20,
#       "show_nabl_accreditation": True,
#       "signature_mode": "dual_pathologist",
#       "primary_color": "#991b1b",
#       "secondary_color": "#374151",
#       "accent_color": "#dc2626",
#       "header_layout": "split",
#       "font_family": "Inter, sans-serif"
#     },
#     "created_at": "2026-10-12T04:10:21.335844Z"
#   },
#   {
#     "id": "f44aa777-3c4d-4ee1-bb88-99eeff112233",
#     "lab_id": "b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22",
#     "name": "Microbiology Culture & Sensitivity Table",
#     "code": "PATH-MIC-03",
#     "department": "Microbiology",
#     "is_default": False,
#     "layout_config": {
#       "header_height_mm": 35,
#       "footer_height_mm": 25,
#       "show_nabl_accreditation": True,
#       "signature_mode": "single_microbiologist",
#       "primary_color": "#065f46",
#       "secondary_color": "#4b5563",
#       "accent_color": "#10b981",
#       "header_layout": "centered",
#       "font_family": "Roboto, sans-serif"
#     },
#     "created_at": "2026-10-12T04:10:21.335857Z"
#   },
#   {
#     "id": "d88bb111-2c3d-4aa5-b77a-22bb33cc4455",
#     "lab_id": "b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22",
#     "name": "Histopathology Narrative & Microscopic Detail",
#     "code": "PATH-HIS-04",
#     "department": "Histopathology",
#     "is_default": False,
#     "layout_config": {
#       "header_height_mm": 30,
#       "footer_height_mm": 22,
#       "show_nabl_accreditation": True,
#       "signature_mode": "dual_pathologist",
#       "primary_color": "#581c87",
#       "secondary_color": "#475569",
#       "accent_color": "#7e22ce",
#       "header_layout": "left-aligned",
#       "font_family": "Georgia, serif"
#     },
#     "created_at": "2026-10-12T04:12:00.120450Z"
#   },
#   {
#     "id": "e99cc222-3d4e-5bb6-c88b-33cc44dd5566",
#     "lab_id": "b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22",
#     "name": "Molecular Diagnostics & RT-PCR Assay Layout",
#     "code": "PATH-MOL-05",
#     "department": "Molecular Diagnostics",
#     "is_default": False,
#     "layout_config": {
#       "header_height_mm": 28,
#       "footer_height_mm": 18,
#       "show_nabl_accreditation": True,
#       "signature_mode": "digital_seal",
#       "primary_color": "#0f766e",
#       "secondary_color": "#334155",
#       "accent_color": "#14b8a6",
#       "header_layout": "split",
#       "font_family": "Inter, sans-serif"
#     },
#     "created_at": "2026-10-12T04:14:10.981200Z"
#   }
# ]
# #     return [
# #   {
# #     "id": "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
# #     "lab_id": "b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22",
# #     "name": "Comprehensive Biochemistry Report",
# #     "code": "PATH-BIO-01",
# #     "department": "Biochemistry",
# #     "is_default": True,
# #     "layout_config": {
# #       "header_height_mm": 32,
# #       "footer_height_mm": 20,
# #       "show_nabl_accreditation": True,
# #       "signature_mode": "digital_seal",
# #       "primary_color": "#1e40af",
# #       "secondary_color": "#4b5563",
# #       "accent_color": "#059669",
# #       "header_layout": "left-aligned",
# #       "font_family": "Inter, sans-serif"
# #     },
# #     "created_at": "2026-10-12T04:10:21.335819Z"
# #   },
# #   {
# #     "id": "c2ffd888-1a2b-4fc6-99ee-11ccbb445566",
# #     "lab_id": "b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22",
# #     "name": "Advanced Hematology & Cell Counter Layout",
# #     "code": "PATH-HEM-02",
# #     "department": "Hematology",
# #     "is_default": False,
# #     "layout_config": {
# #       "header_height_mm": 32,
# #       "footer_height_mm": 20,
# #       "show_nabl_accreditation": True,
# #       "signature_mode": "dual_pathologist",
# #       "primary_color": "#991b1b",
# #       "secondary_color": "#374151",
# #       "accent_color": "#dc2626",
# #       "header_layout": "left-aligned",
# #       "font_family": "Inter, sans-serif"
# #     },
# #     "created_at": "2026-10-12T04:10:21.335844Z"
# #   },
# #   {
# #     "id": "f44aa777-3c4d-4ee1-bb88-99eeff112233",
# #     "lab_id": "b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22",
# #     "name": "Microbiology Culture & Sensitivity Table",
# #     "code": "PATH-MIC-03",
# #     "department": "Microbiology",
# #     "is_default": False,
# #     "layout_config": {
# #       "header_height_mm": 35,
# #       "footer_height_mm": 25,
# #       "show_nabl_accreditation": True,
# #       "signature_mode": "single_microbiologist",
# #       "primary_color": "#065f46",
# #       "secondary_color": "#4b5563",
# #       "accent_color": "#10b981",
# #       "header_layout": "centered",
# #       "font_family": "Roboto, sans-serif"
# #     },
# #     "created_at": "2026-10-12T04:10:21.335857Z"
# #   },
# #   {
# #     "id": "d88bb111-2c3d-4aa5-b77a-22bb33cc4455",
# #     "lab_id": "b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22",
# #     "name": "Histopathology Narrative & Microscopic Detail",
# #     "code": "PATH-HIS-04",
# #     "department": "Histopathology",
# #     "is_default": False,
# #     "layout_config": {
# #       "header_height_mm": 30,
# #       "footer_height_mm": 22,
# #       "show_nabl_accreditation": True,
# #       "signature_mode": "dual_pathologist",
# #       "primary_color": "#581c87",
# #       "secondary_color": "#475569",
# #       "accent_color": "#7e22ce",
# #       "header_layout": "left-aligned",
# #       "font_family": "Merriweather, serif"
# #     },
# #     "created_at": "2026-10-12T04:12:00.120450Z"
# #   },
# #   {
# #     "id": "e99cc222-3d4e-5bb6-c88b-33cc44dd5566",
# #     "lab_id": "b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22",
# #     "name": "Molecular Diagnostics & RT-PCR Assay Layout",
# #     "code": "PATH-MOL-05",
# #     "department": "Molecular Diagnostics",
# #     "is_default": False,
# #     "layout_config": {
# #       "header_height_mm": 28,
# #       "footer_height_mm": 18,
# #       "show_nabl_accreditation": True,
# #       "signature_mode": "digital_seal",
# #       "primary_color": "#0f766e",
# #       "secondary_color": "#334155",
# #       "accent_color": "#14b8a6",
# #       "header_layout": "split_logo_text",
# #       "font_family": "Open Sans, sans-serif"
# #     },
# #     "created_at": "2026-10-12T04:14:10.981200Z"
# #   },
# #   {
# #     "id": "b11dd333-4e5f-6cc7-d99c-44dd55ee6677",
# #     "lab_id": "b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22",
# #     "name": "Urinalysis & Clinical Pathology Report",
# #     "code": "PATH-URI-06",
# #     "department": "Clinical Pathology",
# #     "is_default": False,
# #     "layout_config": {
# #       "header_height_mm": 30,
# #       "footer_height_mm": 20,
# #       "show_nabl_accreditation": False,
# #       "signature_mode": "single_pathologist",
# #       "primary_color": "#0369a1",
# #       "secondary_color": "#52525b",
# #       "accent_color": "#0284c7",
# #       "header_layout": "left-aligned",
# #       "font_family": "Inter, sans-serif"
# #     },
# #     "created_at": "2026-10-12T04:16:45.004123Z"
# #   },
# #   {
# #     "id": "77aee444-5f6a-7dd8-e00d-55ee66ff7788",
# #     "lab_id": "b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22",
# #     "name": "Radiology & Imaging Diagnostic Summary",
# #     "code": "PATH-RAD-07",
# #     "department": "Radiology",
# #     "is_default": False,
# #     "layout_config": {
# #       "header_height_mm": 35,
# #       "footer_height_mm": 25,
# #       "show_nabl_accreditation": True,
# #       "signature_mode": "dual_radiologist",
# #       "primary_color": "#1e293b",
# #       "secondary_color": "#64748b",
# #       "accent_color": "#38bdf8",
# #       "header_layout": "centered",
# #       "font_family": "Roboto, sans-serif"
# #     },
# #     "created_at": "2026-10-12T04:18:22.512390Z"
# #   }
# # ]
#     # return [
#     #     {
#     #         "id": uuid.UUID("a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11"),
#     #         "lab_id": uuid.UUID("b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22"),
#     #         "name": "Comprehensive Biochemistry Report",
#     #         "code": "PATH-BIO-01",
#     #         "department": "Biochemistry",
#     #         "is_default": True,
#     #         "layout_config": {
#     #             "header_layout": "left-aligned",
#     #             "header_height_mm": 32,
#     #             "footer_height_mm": 20,
#     #             "show_nabl_accreditation": True,
#     #             "signature_mode": "digital_seal",
#     #             "font_family": "Inter, sans-serif"
#     #         },
#     #         "created_at": datetime.now(timezone.utc)
#     #     },
#     #     {
#     #         "id": uuid.UUID("c2ffd888-1a2b-4fc6-99ee-11ccbb445566"),
#     #         "lab_id": uuid.UUID("b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22"),
#     #         "name": "Advanced Hematology & Cell Counter Layout",
#     #         "code": "PATH-HEM-02",
#     #         "department": "Hematology",
#     #         "is_default": False,
#     #         "layout_config": {
#     #             "header_layout": "centered",
#     #             "header_height_mm": 32,
#     #             "footer_height_mm": 20,
#     #             "show_nabl_accreditation": True,
#     #             "signature_mode": "dual_pathologist",
#     #             "font_family": "Inter, sans-serif"
#     #         },
#     #         "created_at": datetime.now(timezone.utc)
#     #     },
#     #     {
#     #         "id": uuid.UUID("f44aa777-3c4d-4ee1-bb88-99eeff112233"),
#     #         "lab_id": uuid.UUID("b1ffdd88-8b0a-3de7-aa5c-5aa8ac279b22"),
#     #         "name": "Microbiology Culture & Sensitivity Table",
#     #         "code": "PATH-MIC-03",
#     #         "department": "Microbiology",
#     #         "is_default": False,
#     #         "layout_config": {
#     #             "header_layout": "split",
#     #             "header_height_mm": 35,
#     #             "footer_height_mm": 25,
#     #             "show_nabl_accreditation": True,
#     #             "signature_mode": "single_microbiologist",
#     #             "font_family": "Roboto, sans-serif"
#     #         },
#     #         "created_at": datetime.now(timezone.utc)
#     #     }
#     # ]


# # import uuid
# # from typing import List
# # from fastapi import APIRouter, Depends, status
# # from sqlalchemy import select
# # from sqlalchemy.orm import Session

# # from ..core.database import get_db
# # from ..models.user import User
# # from ..models.report_template import ReportTemplate # Assuming your model exists
# # from ..schemas.report_template import ReportTemplateResponse
# # from ..api.deps import get_current_user_with_lab

# # router = APIRouter(prefix="/report-templates", tags=["Report Templates"])

# # @router.get("", response_model=List[ReportTemplateResponse], status_code=status.HTTP_200_OK)
# # def get_report_templates(
# #     db: Session = Depends(get_db),
# #     current_user: User = Depends(get_current_user_with_lab)
# # ):
# #     """
# #     Retrieves all available clinical report print templates 
# #     scoped strictly to the user's active laboratory tenant.
# #     """
# #     templates = db.execute(
# #         select(ReportTemplate).where(
# #             ReportTemplate.lab_id == current_user.default_lab_id,
# #             ReportTemplate.is_active == True
# #         )
# #     ).scalars().all()

# #     return templates