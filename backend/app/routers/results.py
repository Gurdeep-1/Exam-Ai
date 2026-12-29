"""ExamAI — Results router (replaces routes/results.js)"""
from fastapi import APIRouter, Depends

from app.controllers import results as ctrl
from app.middleware.auth import get_current_user, require_roles

router = APIRouter(prefix="/results", tags=["results"])
_auth = Depends(get_current_user)
_admin = Depends(require_roles("admin", "superadmin"))


@router.get("/exam/{exam_id}", dependencies=[_admin])
async def get_exam_results(exam_id: str):
    return await ctrl.get_exam_results(exam_id)


@router.get("/exam/{exam_id}/stats", dependencies=[_admin])
async def get_class_stats(exam_id: str):
    return await ctrl.get_class_stats(exam_id)


@router.get("/attempt/{attempt_id}")
async def get_student_result(attempt_id: str, current_user: dict = _auth):
    return await ctrl.get_student_result(attempt_id, current_user)
