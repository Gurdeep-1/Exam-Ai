"""ExamAI — Exams router (replaces routes/exams.js)"""
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query

from app.controllers import exams as ctrl
from app.middleware.auth import get_current_user, require_roles
from app.schemas import CamelModel
from app.schemas.exam import CreateExamRequest, QuestionIn, UpdateExamRequest

router = APIRouter(prefix="/exams", tags=["exams"])
_auth = Depends(get_current_user)
_admin = Depends(require_roles("admin", "superadmin"))


class UpdateStatusBody(CamelModel):
    status: Literal["draft", "scheduled", "live", "ended", "cancelled"]


@router.get("")
async def get_exams(
    status: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    user: dict = _auth,
):
    return await ctrl.get_exams(user, status, page, limit)


@router.get("/stats", dependencies=[_admin])
async def get_exam_stats(user: dict = _auth):
    return await ctrl.get_exam_stats()


@router.get("/{exam_id}/student")
async def get_exam_for_student(exam_id: str, user: dict = _auth):
    return await ctrl.get_exam_for_student(exam_id, user)


@router.get("/{exam_id}")
async def get_exam(exam_id: str, user: dict = _auth):
    return await ctrl.get_exam(exam_id, user)


@router.post("", status_code=201)
async def create_exam(body: CreateExamRequest, user: dict = Depends(require_roles("admin", "superadmin"))):
    return await ctrl.create_exam(body, user)


@router.put("/{exam_id}")
async def update_exam(exam_id: str, body: UpdateExamRequest, user: dict = Depends(require_roles("admin", "superadmin"))):
    return await ctrl.update_exam(exam_id, body, user)


@router.patch("/{exam_id}/publish")
async def publish_exam(exam_id: str, user: dict = Depends(require_roles("admin", "superadmin"))):
    return await ctrl.publish_exam(exam_id, user)


@router.patch("/{exam_id}/status")
async def update_exam_status(exam_id: str, body: UpdateStatusBody, user: dict = Depends(require_roles("admin", "superadmin"))):
    return await ctrl.update_exam_status(exam_id, body.status, user)


@router.delete("/{exam_id}")
async def delete_exam(exam_id: str, user: dict = Depends(require_roles("admin", "superadmin"))):
    return await ctrl.delete_exam(exam_id, user)


# ── Questions ─────────────────────────────────────────────
@router.post("/{exam_id}/questions", status_code=201)
async def add_question(exam_id: str, body: QuestionIn, user: dict = Depends(require_roles("admin", "superadmin"))):
    return await ctrl.add_question(exam_id, body, user)


@router.put("/{exam_id}/questions/{qid}")
async def update_question(exam_id: str, qid: str, body: QuestionIn, user: dict = Depends(require_roles("admin", "superadmin"))):
    return await ctrl.update_question(exam_id, qid, body, user)


@router.delete("/{exam_id}/questions/{qid}")
async def delete_question(exam_id: str, qid: str, user: dict = Depends(require_roles("admin", "superadmin"))):
    return await ctrl.delete_question(exam_id, qid, user)
