"""
ExamAI — Attempt controller (replaces attemptController.js).
start, saveAnswer, submit, getAttempt, getMyAttempts, getExamAttempts
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse

from app.database import transactional
from app.logger import logger
from app.models.attempt import Answer, Attempt, AttemptStatus
from app.models.exam import Exam
from app.schemas.attempt import SaveAnswerRequest, StartAttemptRequest
from app.socket_manager import get_io


def _not_found(msg: str = "Attempt not found") -> HTTPException:
    return HTTPException(
        status_code=404, detail=msg, headers={"X-Error-Code": "NOT_FOUND"}
    )


def _as_utc(value: datetime) -> datetime:
    return (
        value.replace(tzinfo=timezone.utc)
        if value.tzinfo is None
        else value.astimezone(timezone.utc)
    )


def _exam_is_open(
    status: str, scheduled_at: datetime, ends_at: datetime | None
) -> bool:
    now = datetime.now(timezone.utc)
    return (
        status in ("live", "scheduled")
        and _as_utc(scheduled_at) <= now
        and (ends_at is None or _as_utc(ends_at) > now)
    )


def _attempt_deadline(attempt: Any, exam: Any) -> datetime:
    duration_deadline = _as_utc(attempt.started_at) + timedelta(minutes=exam.duration)
    if exam.ends_at:
        return min(duration_deadline, _as_utc(exam.ends_at))
    return duration_deadline


@transactional
async def start_attempt(
    body: StartAttemptRequest, user: dict, request: Request
) -> dict:
    exam_id = body.exam_id
    student_id = user["id"]

    exam_db = await Exam.get(exam_id, lock=True)
    if not exam_db:
        raise HTTPException(status_code=404, detail="Exam not found")
    if not _exam_is_open(exam_db.status.value, exam_db.scheduled_at, exam_db.ends_at):
        raise HTTPException(
            status_code=400,
            detail="Exam is not currently live",
            headers={"X-Error-Code": "EXAM_NOT_LIVE"},
        )
    allowed = exam_db.allowed_students or []
    if allowed and student_id not in [str(x) for x in allowed]:
        raise HTTPException(status_code=403, detail="You are not enrolled in this exam")

    existing = await Attempt.first(
        "exam_id = %s AND student_id = %s", (exam_id, student_id)
    )
    if existing:
        if existing.status == AttemptStatus.in_progress:
            return {"success": True, "data": existing.to_dict()}
        raise HTTPException(
            status_code=400,
            detail="You have already submitted this exam",
            headers={"X-Error-Code": "ALREADY_SUBMITTED"},
        )

    attempt_db = Attempt(
        exam_id=str(exam_db.id),
        student_id=student_id,
        time_remaining=exam_db.duration * 60,
        ip_address=request.client.host if request.client else None,
        browser_info=request.headers.get("user-agent"),
    )
    await attempt_db.insert()
    logger.info("Attempt started", email=user.get("email"), exam=exam_db.title)
    return {"success": True, "data": attempt_db.to_dict()}


@transactional
async def save_answer(attempt_id: str, body: SaveAnswerRequest, user: dict) -> dict:
    attempt_db = await Attempt.get(attempt_id, lock=True)
    if not attempt_db or str(attempt_db.student_id) != user["id"]:
        raise _not_found()
    if attempt_db.status != AttemptStatus.in_progress:
        raise HTTPException(
            status_code=400,
            detail="Exam already submitted",
            headers={"X-Error-Code": "ALREADY_SUBMITTED"},
        )

    exam_db = await Exam.get(str(attempt_db.exam_id))
    if not exam_db:
        raise HTTPException(status_code=404, detail="Exam not found")
    if datetime.now(timezone.utc) >= _attempt_deadline(attempt_db, exam_db):
        attempt_db.compute_grade(exam_db, auto_submitted=True)
        attempt_db.updated_at = datetime.now(timezone.utc)
        await attempt_db.save()
        return JSONResponse(
            status_code=409,
            content={
                "success": False,
                "message": "Exam time has expired",
                "code": "EXAM_EXPIRED",
            },
        )

    question = next((q for q in exam_db.questions if q.id == body.question_id), None)
    if question is None or (
        body.selected_option_id is not None
        and body.selected_option_id not in {o.id for o in question.options}
    ):
        raise HTTPException(422, "Invalid question or option")

    existing_ans = next(
        (a for a in attempt_db.answers if a.question_id == body.question_id), None
    )
    if existing_ans:
        existing_ans.selected_option_id = body.selected_option_id
        existing_ans.marked_for_review = body.marked_for_review or False
        existing_ans.time_spent = body.time_spent or 0
    else:
        attempt_db.answers.append(
            Answer(
                question_id=body.question_id,
                selected_option_id=body.selected_option_id,
                marked_for_review=body.marked_for_review or False,
                time_spent=body.time_spent or 0,
            )
        )
    attempt_db.updated_at = datetime.now(timezone.utc)
    await attempt_db.save()
    return {"success": True, "data": {"questionId": body.question_id, "saved": True}}


@transactional
async def submit_attempt(attempt_id: str, user: dict) -> dict:
    io = get_io()

    attempt_db = await Attempt.get(attempt_id, lock=True)
    if not attempt_db or str(attempt_db.student_id) != user["id"]:
        raise _not_found()
    if attempt_db.status != AttemptStatus.in_progress:
        return {"success": True, "data": attempt_db.to_dict()}

    exam_db = await Exam.get(str(attempt_db.exam_id))
    if not exam_db:
        raise HTTPException(status_code=404, detail="Exam not found")

    expired = datetime.now(timezone.utc) >= _attempt_deadline(attempt_db, exam_db)
    attempt_db.compute_grade(exam_db, auto_submitted=expired)
    attempt_db.updated_at = datetime.now(timezone.utc)
    await attempt_db.save()
    logger.info("Exam submitted", email=user.get("email"), score=attempt_db.score)

    await io.emit(
        "exam:student_submit",
        {
            "studentId": user["id"],
            "name": user.get("name"),
            "examId": str(attempt_db.exam_id),
            "attemptId": str(attempt_db.id),
            "score": attempt_db.score,
            "percentage": attempt_db.percentage,
            "grade": attempt_db.grade,
        },
        room=f"admin:{attempt_db.exam_id}",
    )
    return {"success": True, "data": attempt_db.to_dict()}


async def get_attempt(attempt_id: str, user: dict) -> dict:
    attempt_db = await Attempt.get(attempt_id)
    if not attempt_db:
        raise _not_found()
    if user["role"] == "student" and str(attempt_db.student_id) != user["id"]:
        raise HTTPException(status_code=403, detail="Access denied")
    return {"success": True, "data": attempt_db.to_dict()}


async def get_my_attempts(user: dict) -> dict:
    attempts_db = await Attempt.rows(
        "student_id = %s", (user["id"],), suffix="ORDER BY created_at DESC"
    )
    exam_cache: dict[str, dict] = {}
    output = []
    for a in attempts_db:
        d = a.to_dict()
        eid = d["examId"]
        if eid not in exam_cache:
            try:
                ex = await Exam.get(eid)
                if ex:
                    exam_cache[eid] = {
                        "id": str(ex.id),
                        "title": ex.title,
                        "subject": ex.subject,
                        "grade": ex.grade,
                        "duration": ex.duration,
                    }
            except Exception:
                pass
        if eid in exam_cache:
            d["examId"] = exam_cache[eid]
        output.append(d)
    return {"success": True, "data": output}


async def get_exam_attempts(exam_id: str, user: dict) -> dict:
    attempts_db = await Attempt.rows(
        "exam_id = %s", (exam_id,), suffix="ORDER BY score DESC NULLS LAST"
    )
    return {"success": True, "data": [a.to_dict() for a in attempts_db]}
