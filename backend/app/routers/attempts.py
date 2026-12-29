"""ExamAI — Attempts router (replaces routes/attempts.js)"""
from fastapi import APIRouter, Depends, Request

from app.controllers import attempts as ctrl
from app.middleware.auth import get_current_user, require_roles
from app.schemas.attempt import SaveAnswerRequest, StartAttemptRequest

router = APIRouter(prefix="/attempts", tags=["attempts"])
_auth = Depends(get_current_user)
_student = Depends(require_roles("student"))


@router.post("", status_code=201)
async def start_attempt(body: StartAttemptRequest, request: Request, user: dict = _student):
    return await ctrl.start_attempt(body, user, request)


@router.get("/me")
async def get_my_attempts(user: dict = _student):
    return await ctrl.get_my_attempts(user)


@router.get("/exam/{exam_id}")
async def get_exam_attempts(exam_id: str, user: dict = Depends(require_roles("admin", "superadmin"))):
    return await ctrl.get_exam_attempts(exam_id, user)


@router.get("/{attempt_id}")
async def get_attempt(attempt_id: str, user: dict = _auth):
    return await ctrl.get_attempt(attempt_id, user)


@router.patch("/{attempt_id}/answer")
async def save_answer(attempt_id: str, body: SaveAnswerRequest, user: dict = _student):
    return await ctrl.save_answer(attempt_id, body, user)


@router.post("/{attempt_id}/submit")
async def submit_attempt(attempt_id: str, user: dict = _student):
    return await ctrl.submit_attempt(attempt_id, user)
