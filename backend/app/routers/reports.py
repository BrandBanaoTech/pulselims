from fastapi import APIRouter


router = APIRouter(prefix="/labs")

@router.get("")
def get_templates():
    pass