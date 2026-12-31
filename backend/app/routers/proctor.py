"""ExamAI — Proctor router (replaces routes/proctor.js)."""
from typing import Optional

from fastapi import APIRouter, Depends

from app.controllers import proctor as ctrl
from app.middleware.auth import require_roles
from app.schemas import CamelModel

router = APIRouter(prefix="/proctor", tags=["proctor"])
_admin = Depends(require_roles("admin", "superadmin"))


class WarnBody(CamelModel):
    student_id: str
    exam_id: str
    message: Optional[str] = ""


class TerminateBody(CamelModel):
    student_id: str
    exam_id: str
    reason: Optional[str] = ""


@router.get("/exam/{exam_id}/sessions", dependencies=[_admin])
async def get_active_sessions(exam_id: str):
    return await ctrl.get_active_sessions(exam_id)


@router.get("/exam/{exam_id}/flags", dependencies=[_admin])
async def get_flags(exam_id: str):
    return await ctrl.get_flags(exam_id)


@router.patch("/flags/{flag_id}/resolve", dependencies=[_admin])
async def resolve_flag(flag_id: str):
    return await ctrl.resolve_flag(flag_id)


@router.post("/warn", dependencies=[_admin])
async def warn_student(body: WarnBody):
    return await ctrl.warn_student(body.student_id, body.exam_id, body.message or "")


@router.post("/terminate", dependencies=[_admin])
async def terminate_student(body: TerminateBody):
    return await ctrl.terminate_student(body.student_id, body.exam_id, body.reason or "")
