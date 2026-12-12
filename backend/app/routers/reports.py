import uuid

from fastapi import APIRouter, Depends, HTTPException

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..api.deps import require_lab_permission
from ..core.database import get_db
from ..models.testdictionary import MasterCatalogTest
from ..models.intake import Intake
from ..models.lab import LabTest
from ..models.user import User
from ..schemas.auth import TokenPayload


router = APIRouter(prefix="/reports", tags=["Reports"])

@router.get("")
def get_templates():
    return {"message": "This is the reports endpoint. You can retrieve report information here."}

@router.get("/{intake_id}")
def get_results(
    intake_id: uuid.UUID,
    is_active: bool = True,
    db: Session = Depends(get_db),
    token: TokenPayload = Depends(require_lab_permission("manage_intakes"))
    ):
    
    user_uuid = uuid.UUID(token.sub)
    user_lab_id = db.execute(select(User.default_lab_id).where(User.id == user_uuid)).scalar()

    intake = db.execute(select(Intake).where(Intake.id == intake_id, Intake.lab_id == user_lab_id)).scalars().first()
    if not intake: raise HTTPException(status_code=404, detail="Order not found.")
    print(f"Retrieved intake: {intake.test_ids[0]}")
    stmt = (
        select(LabTest)
        .options(selectinload(LabTest.master_test))
        .join(User, User.default_lab_id == LabTest.lab_id)
        .where(
            User.id == user_uuid,
            LabTest.is_active == is_active,
            LabTest.id == uuid.UUID(intake.test_ids[0])
        )
        .order_by(LabTest.name)
    )
    
    tests = db.execute(stmt).scalars().all()
    # test = db.execute(select(MasterCatalogTest).where(MasterCatalogTest.id == uuid.UUID(intake.lab.in_tests.test_ids[0]))).scalars().all()
    print(f"Retrieved tests: {tests[0].master_test.official_name} with LOINC code: {tests[0].master_test.loinc_code}")
    print(f"Retrieved tests: {tests[0].master_test.pdf_result_fields}")
    return [
       {
         "groupName": {tests[0].master_test.official_name},
         "parameters": [
             {"id": tests[0].master_test.id, "name": tests[0].master_test.pdf_result_fields[0], "result": "", "flag": "", "unit": "", "referenceValue": ""}
             ]
      #    "parameters": [
      #      { "id": "p4", "name": "Blood Urea Nitrogen (BUN)", "result": "", "flag": "Normal", "unit": "mg/dL", "referenceValue": "7 - 20" },
      #      { "id": "p5", "name": "Serum Creatinine", "result": "", "flag": "", "unit": "mg/dL", "referenceValue": "0.6 - 1.2" },
      #      { "id": "p6", "name": "Calcium", "result": "7.8", "flag": "", "unit": "mg/dL", "referenceValue": "8.5 - 10.2" },
      #  ]
     }]