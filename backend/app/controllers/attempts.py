"""
ExamAI — Attempt controller (replaces attemptController.js).
start, saveAnswer, submit, getAttempt, getMyAttempts, getExamAttempts
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse
from psycopg.types.json import Jsonb

from app.database import connection, transactional
from app.logger import logger
from app.notifications import enqueue
from app.models.attempt import Answer, Attempt, AttemptStatus
from app.models.exam import Exam
from app.schemas.attempt import SaveAnswerRequest, StartAttemptRequest
from app.socket_manager import notify_completion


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


def _attempt_deadline(attempt: Attempt, duration: int, ends_at: datetime | None) -> datetime:
    duration_deadline = _as_utc(attempt.started_at) + timedelta(minutes=duration)
    if ends_at:
        return min(duration_deadline, _as_utc(ends_at))
    return duration_deadline


@transactional
async def start_attempt(
    body: StartAttemptRequest, user: dict, request: Request
) -> dict:
    exam_id = body.exam_id
    student_id = user["id"]

    # Multiple students can start together. Hold edits and closure until commit.
    async with connection() as conn:
        cursor = await conn.execute(
            "SELECT status, scheduled_at, ends_at, allowed_students, duration, title "
            "FROM exams WHERE id = %s FOR SHARE", (exam_id,)
        )
        exam = await cursor.fetchone()
    if not exam:
        raise HTTPException(status_code=404, detail="Exam not found")
    if not _exam_is_open(exam["status"], exam["scheduled_at"], exam["ends_at"]):
        raise HTTPException(
            status_code=400,
            detail="Exam is not currently live",
            headers={"X-Error-Code": "EXAM_NOT_LIVE"},
        )
    if exam["allowed_students"] and student_id not in exam["allowed_students"]:
        raise HTTPException(status_code=403, detail="You are not enrolled in this exam")

    attempt_db = Attempt(
        exam_id=exam_id,
        student_id=student_id,
        time_remaining=exam["duration"] * 60,
        ip_address=request.client.host if request.client else None,
        browser_info=request.headers.get("user-agent"),
    )
    # The unique (exam_id, student_id) constraint arbitrates duplicate starts.
    if await attempt_db.insert(ignore_conflict=True):
        logger.info("Attempt started", email=user.get("email"), exam=exam["title"])
        return {"success": True, "data": attempt_db.to_dict()}

    existing = await Attempt.first(
        "exam_id = %s AND student_id = %s", (exam_id, student_id)
    )
    if existing is None:
        raise HTTPException(status_code=409, detail="Unable to start attempt")
    if existing.status == AttemptStatus.in_progress:
        return {"success": True, "data": existing.to_dict()}
    raise HTTPException(
        status_code=400,
        detail="You have already submitted this exam",
        headers={"X-Error-Code": "ALREADY_SUBMITTED"},
    )


async def save_answer(attempt_id: str, body: SaveAnswerRequest, user: dict):
    result = await _save_answer(attempt_id, body, user)
    if isinstance(result, Attempt):
        await notify_completion(result)
        return JSONResponse(
            status_code=409,
            content={"success": False, "message": "Exam time has expired", "code": "EXAM_EXPIRED"},
        )
    return result


@transactional
async def _save_answer(attempt_id: str, body: SaveAnswerRequest, user: dict) -> dict | Attempt:
    attempt_db = await Attempt.get(attempt_id, lock=True)
    if not attempt_db or str(attempt_db.student_id) != user["id"]:
        raise _not_found()
    if attempt_db.status != AttemptStatus.in_progress:
        raise HTTPException(
            status_code=400,
            detail="Exam already submitted",
            headers={"X-Error-Code": "ALREADY_SUBMITTED"},
        )

    # Check both identifiers in the same question without fetching and parsing
    # the entire exam on every save. Grading still loads the complete exam.
    question: dict[str, Any] = {"id": body.question_id}
    if body.selected_option_id is not None:
        question["options"] = [{"id": body.selected_option_id}]
    async with connection() as conn:
        cursor = await conn.execute(
            "SELECT duration, ends_at, questions @> %s AS valid FROM exams WHERE id = %s",
            (Jsonb([question]), attempt_db.exam_id),
        )
        exam = await cursor.fetchone()
    if not exam:
        raise HTTPException(status_code=404, detail="Exam not found")
    deadline = _attempt_deadline(attempt_db, exam["duration"], exam["ends_at"])
    if datetime.now(timezone.utc) >= deadline:
        exam_db = await Exam.get(str(attempt_db.exam_id))
        if not exam_db:
            raise HTTPException(status_code=404, detail="Exam not found")
        attempt_db.compute_grade(exam_db, auto_submitted=True)
        attempt_db.updated_at = datetime.now(timezone.utc)
        await attempt_db.save()
        await enqueue(attempt_db)
        return attempt_db

    if not exam["valid"]:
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


async def submit_attempt(attempt_id: str, user: dict) -> dict:
    attempt, changed = await _submit_attempt(attempt_id, user)
    if changed:
        await notify_completion(attempt, user.get("name"))
    return {"success": True, "data": attempt.to_dict()}


@transactional
async def _submit_attempt(attempt_id: str, user: dict) -> tuple[Attempt, bool]:
    attempt_db = await Attempt.get(attempt_id, lock=True)
    if not attempt_db or str(attempt_db.student_id) != user["id"]:
        raise _not_found()
    if attempt_db.status != AttemptStatus.in_progress:
        return attempt_db, False

    exam_db = await Exam.get(str(attempt_db.exam_id))
    if not exam_db:
        raise HTTPException(status_code=404, detail="Exam not found")

    expired = datetime.now(timezone.utc) >= _attempt_deadline(attempt_db, exam_db.duration, exam_db.ends_at)
    attempt_db.compute_grade(exam_db, auto_submitted=expired)
    attempt_db.updated_at = datetime.now(timezone.utc)
    await attempt_db.save()
    await enqueue(attempt_db)
    logger.info("Exam submitted", email=user.get("email"), score=attempt_db.score)

    return attempt_db, True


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
