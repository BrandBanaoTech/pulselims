import uuid
import logging
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, exc
from sqlalchemy.orm import Session, selectinload

from ..core.database import get_db
from ..models.user import User
from ..models.lab import LabTest
from ..models.report import LabTestParameterOverride
from ..models.testdictionary import MasterCatalogParameter, MasterCatalogTest
from ..schemas.testdictionary import (
    MasterCatalogTestResponse, 
    LabParameterOverrideInput,
    LabTestCreate, 
    LabTestUpdate, 
    LabTestResponse
)
from ..schemas.auth import TokenPayload

# 🚀 Use our Contextual Dependency for Zero-Trust RBAC
from ..api.deps import require_lab_permission

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/tests", tags=["Local Lab Test Dictionary"])


def _build_parameter_overrides(
    db: Session,
    master_test_id: uuid.UUID | None,
    overrides: List[LabParameterOverrideInput],
) -> list[LabTestParameterOverride]:
    if not overrides:
        return []
    if not master_test_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Parameter overrides require a test linked to the master catalog.",
        )

    parameter_ids = [item.master_parameter_id for item in overrides]
    if len(parameter_ids) != len(set(parameter_ids)):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="A master parameter can only be overridden once.",
        )

    parameters = db.execute(
        select(MasterCatalogParameter).where(
            MasterCatalogParameter.master_test_id == master_test_id,
            MasterCatalogParameter.id.in_(parameter_ids),
        )
    ).scalars().all()
    parameters_by_id = {parameter.id: parameter for parameter in parameters}
    if set(parameters_by_id) != set(parameter_ids):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="One or more parameters do not belong to this master test.",
        )

    for item in overrides:
        parameter = parameters_by_id[item.master_parameter_id]
        low = item.reference_low if item.reference_low is not None else parameter.reference_low
        high = item.reference_high if item.reference_high is not None else parameter.reference_high
        if low is not None and high is not None and low > high:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Reference high must be greater than or equal to reference low for {parameter.name}.",
            )

    return [
        LabTestParameterOverride(
            master_parameter_id=item.master_parameter_id,
            unit=item.unit,
            reference_value=item.reference_value,
            reference_low=item.reference_low,
            reference_high=item.reference_high,
            is_active=item.is_active,
        )
        for item in overrides
    ]


def _sync_parameter_overrides(
    db: Session,
    test: LabTest,
    overrides: List[LabParameterOverrideInput],
) -> None:
    requested = _build_parameter_overrides(db, test.master_test_id, overrides)
    existing_by_parameter = {
        override.master_parameter_id: override
        for override in test.parameter_overrides
    }
    synchronized = []

    for override in requested:
        existing = existing_by_parameter.pop(override.master_parameter_id, None)
        if existing is None:
            synchronized.append(override)
            continue

        existing.unit = override.unit
        existing.reference_value = override.reference_value
        existing.reference_low = override.reference_low
        existing.reference_high = override.reference_high
        existing.is_active = override.is_active
        synchronized.append(existing)

    test.parameter_overrides = synchronized


def _is_billing_code_conflict(error: exc.IntegrityError) -> bool:
    original = error.orig
    constraint_name = getattr(getattr(original, "diag", None), "constraint_name", None)
    if constraint_name == "uix_lab_id_test_code":
        return True

    message = str(original).lower()
    return (
        "uix_lab_id_test_code" in message
        or "lab_tests.lab_id, lab_tests.code" in message
    )


# ==========================================
# 1. SEARCH MASTER CATALOG (Global Reference)
# ==========================================
@router.get("/master-catalog", response_model=List[MasterCatalogTestResponse])
def search_master_catalog(
    search: str = "",
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("view_tests")),
):
    """
    Search the global LOINC-mapped Master Catalog.
    Used by the frontend to populate the 'Add Test' autocomplete dropdown.
    """
    stmt = select(MasterCatalogTest).options(
        selectinload(MasterCatalogTest.parameters)
    )
    if search:
        stmt = stmt.where(
            (MasterCatalogTest.official_name.ilike(f"%{search}%")) |
            (MasterCatalogTest.loinc_code.ilike(f"%{search}%"))
        )
    
    stmt = stmt.limit(50)
    return db.execute(stmt).scalars().all()


# ==========================================
# 2. GET LAB'S LOCAL DICTIONARY
# ==========================================
@router.get("", response_model=List[LabTestResponse])
def get_lab_tests(
    is_active: bool = True,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("view_tests"))
):
    """
    Retrieves the tenant-specific active test dictionary for the current workspace.
    """
    user_uuid = uuid.UUID(token.sub)
    
    # ⚡ HIGH-PERFORMANCE SQL: 
    # 1. Joins the User table to automatically filter by default_lab_id.
    # 2. Uses `selectinload` to fetch the Master Catalog link in a single batch query (No N+1 problem).
    stmt = (
        select(LabTest)
        .options(
            selectinload(LabTest.master_test).selectinload(MasterCatalogTest.parameters),
            selectinload(LabTest.parameter_overrides),
        )
        .join(User, User.default_lab_id == LabTest.lab_id)
        .where(
            User.id == user_uuid,
            LabTest.is_active == is_active
        )
        .order_by(LabTest.name)
    )
    
    tests = db.execute(stmt).scalars().all()
    
    # 🚀 MAGIC: No manual mapping loops needed! 
    # Pydantic reads the @property decorators in your LabTest model automatically.
    return tests


# ==========================================
# 3. ADD TEST TO LAB DICTIONARY
# ==========================================
@router.post("", response_model=LabTestResponse, status_code=status.HTTP_201_CREATED)
def create_lab_test(
    payload: LabTestCreate,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("manage_tests"))
):
    """
    Adds a new test to the lab's local dictionary using the contextual default lab.
    """
    user_uuid = uuid.UUID(token.sub)
    
    # Securely fetch the active workspace ID
    user_lab_id = db.execute(select(User.default_lab_id).where(User.id == user_uuid)).scalar()
    if not user_lab_id:
        raise HTTPException(status_code=400, detail="No active workspace found.")

    parameter_overrides = _build_parameter_overrides(
        db,
        payload.master_test_id,
        payload.parameter_overrides,
    )
    new_test = LabTest(
        lab_id=user_lab_id,
        **payload.model_dump(exclude={"parameter_overrides"}),
        parameter_overrides=parameter_overrides,
    )
    
    db.add(new_test)
    
    try:
        db.commit()
        db.refresh(new_test)
    except exc.IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"A test with the local code '{payload.code}' already exists in this lab."
        )

    # 🚀 MAGIC: Pydantic will lazy-load the master_test properties automatically.
    return new_test


# ==========================================
# 4. UPDATE LOCAL LAB TEST
# ==========================================
@router.put("/{test_id}", response_model=LabTestResponse)
def update_lab_test(
    test_id: uuid.UUID,
    payload: LabTestUpdate,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("manage_tests"))
):
    """
    Updates pricing, TAT, guidelines, or active status of a local lab test.
    """
    user_uuid = uuid.UUID(token.sub)
    
    # 🛡️ ZERO-TRUST QUERY: Guarantee the test belongs to the user's active default lab
    stmt = (
        select(LabTest)
        .options(
            selectinload(LabTest.master_test).selectinload(MasterCatalogTest.parameters),
            selectinload(LabTest.parameter_overrides),
        )
        .join(User, User.default_lab_id == LabTest.lab_id)
        .where(
            LabTest.id == test_id,
            User.id == user_uuid
        )
    )
    test = db.execute(stmt).scalars().first()
    
    if not test:
        logger.warning(f"IDOR attempt blocked: User {user_uuid} tried to update test {test_id}")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, 
            detail="Test not found in your current workspace."
        )

    # Apply updates dynamically
    parameter_overrides = (
        payload.parameter_overrides
        if "parameter_overrides" in payload.model_fields_set
        else None
    )
    update_data = payload.model_dump(
        exclude_unset=True,
        exclude={"parameter_overrides"},
    )
    if "code" in update_data:
        duplicate_code = db.execute(
            select(LabTest.id).where(
                LabTest.lab_id == test.lab_id,
                LabTest.code == update_data["code"],
                LabTest.id != test.id,
            )
        ).scalar_one_or_none()
        if duplicate_code is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Billing code conflict. Another test is already using this code.",
            )

    for key, value in update_data.items():
        setattr(test, key, value)
    if parameter_overrides is not None:
        _sync_parameter_overrides(
            db,
            test,
            parameter_overrides,
        )
        
    try:
        db.commit()
        db.refresh(test)
    except exc.IntegrityError as error:
        db.rollback()
        if _is_billing_code_conflict(error):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Billing code conflict. Another test is already using this code.",
            ) from error
        logger.exception("Database integrity error while updating local lab test.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="The test could not be updated due to a database integrity error.",
        ) from error

    # 🚀 MAGIC: Pydantic handles the loinc_code and pdf_result_fields via the @property automatically.
    return test


# ==========================================
# 5. DELETE LOCAL LAB TEST
# ==========================================
@router.delete("/{test_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_lab_test(
    test_id: uuid.UUID,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("manage_tests"))
):
    """
    Permanently removes a test from the tenant lab's local dictionary.
    """
    user_uuid = uuid.UUID(token.sub)
    
    stmt = (
        select(LabTest)
        .join(User, User.default_lab_id == LabTest.lab_id)
        .where(
            LabTest.id == test_id,
            User.id == user_uuid
        )
    )
    test = db.execute(stmt).scalars().first()
    
    if not test:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, 
            detail="Test not found in your current workspace."
        )

    db.delete(test)
    db.commit()
    
    return None