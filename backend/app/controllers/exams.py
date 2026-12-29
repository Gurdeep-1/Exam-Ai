"""
ExamAI — Exam controller (replaces examController.js).
Full parity: list, get, create, update, publish, delete, add/update/delete questions.
"""

from __future__ import annotations

from datetime import UTC, datetime, timezone
from typing import Optional

from fastapi import HTTPException

from app.database import transactional
from app.logger import logger
from app.models.attempt import Attempt
from app.models.exam import (
    Exam,
    ExamOption,
    ExamQuestion,
    ExamStatus,
    ProctorSettings,
    _serialize_question,
)
from app.schemas.exam import CreateExamRequest, QuestionIn, UpdateExamRequest


def _not_found(msg: str = "Exam not found") -> HTTPException:
    return HTTPException(
        status_code=404, detail=msg, headers={"X-Error-Code": "NOT_FOUND"}
    )


def _forbidden(msg: str) -> HTTPException:
    return HTTPException(
        status_code=403, detail=msg, headers={"X-Error-Code": "FORBIDDEN"}
    )


def _bad_request(msg: str, code: str = "BAD_REQUEST") -> HTTPException:
    return HTTPException(status_code=400, detail=msg, headers={"X-Error-Code": code})


def _as_utc(value: datetime) -> datetime:
    return (
        value.replace(tzinfo=timezone.utc)
        if value.tzinfo is None
        else value.astimezone(timezone.utc)
    )


def _exam_is_open(
    status: str, scheduled_at: datetime, ends_at: Optional[datetime]
) -> bool:
    now = datetime.now(timezone.utc)
    return (
        status in ("live", "scheduled")
        and _as_utc(scheduled_at) <= now
        and (ends_at is None or _as_utc(ends_at) > now)
    )


async def get_exams(
    user: dict,
    status_filter: Optional[str] = None,
    page: int = 1,
    limit: int = 20,
) -> dict:
    page = max(1, page)
    limit = max(1, limit)

    where, params = "TRUE", ()
    if user["role"] == "student":
        where = "status IN ('scheduled', 'live') AND (allowed_students = '[]' OR allowed_students ? %s)"
        params = (user["id"],)
    elif status_filter:
        where, params = "status = %s", (status_filter,)
    total = await Exam.count(where, params)
    exams_db = await Exam.rows(
        where,
        (*params, limit, (page - 1) * limit),
        suffix="ORDER BY scheduled_at DESC, id LIMIT %s OFFSET %s",
    )
    serialized = [
        e.student_summary() if user["role"] == "student" else e.to_dict()
        for e in exams_db
    ]
    return {
        "success": True,
        "data": {
            "data": serialized,
            "total": total,
            "page": page,
            "limit": limit,
            "totalPages": max(1, -(-total // limit)),
        },
    }


async def get_exam_stats() -> dict:
    active = await Exam.count("status = 'live'")
    total = await Exam.count()
    students = await Attempt.count("status = 'in_progress'")
    return {
        "success": True,
        "data": {
            "activeExams": active,
            "totalExams": total,
            "studentsOnline": students,
        },
    }


async def get_exam(exam_id: str, user: dict) -> dict:
    exam_db = await Exam.get(exam_id)
    if not exam_db:
        raise _not_found()

    if user["role"] == "student":
        return await get_exam_for_student(exam_id, user)

    return {"success": True, "data": exam_db.to_dict()}


async def get_exam_for_student(exam_id: str, user: dict) -> dict:
    exam_db = await Exam.get(exam_id)
    if not exam_db:
        raise _not_found()
    if not _exam_is_open(exam_db.status.value, exam_db.scheduled_at, exam_db.ends_at):
        raise HTTPException(
            status_code=403, detail="This exam is not currently available"
        )
    allowed = exam_db.allowed_students or []
    if allowed and user["id"] not in [str(x) for x in allowed]:
        raise _forbidden("You are not enrolled in this exam")
    return {"success": True, "data": exam_db.to_student_view()}


def validate_published_exam(exam: Exam) -> None:
    """A published single-choice exam must have an unambiguous answer key."""
    if exam.status not in (ExamStatus.scheduled, ExamStatus.live):
        return
    if not exam.questions:
        raise _bad_request("Add a question before publishing", "NO_QUESTIONS")
    if exam.ends_at and _as_utc(exam.ends_at) <= _as_utc(exam.scheduled_at):
        raise _bad_request(
            "Closing time must follow the start time", "INVALID_SCHEDULE"
        )
    seen = set()
    for question in exam.questions:
        if not question.text.strip() or not question.id or question.id in seen:
            raise _bad_request(
                "Every question needs text and a unique ID", "INVALID_QUESTION"
            )
        seen.add(question.id)
        options = question.options
        if (
            any(not option.text.strip() or not option.id for option in options)
            or len({option.id for option in options}) != len(options)
            or sum(option.is_correct for option in options) != 1
        ):
            raise _bad_request(
                "Each question needs distinct option IDs, option text and one correct answer",
                "INVALID_OPTIONS",
            )


async def ensure_editable(exam):
    if (
        _exam_is_open(exam.status.value, exam.scheduled_at, exam.ends_at)
        or exam.status.value in ("live", "ended")
        or await Attempt.count("exam_id = %s", (exam.id,))
    ):
        raise _bad_request("This exam is locked for grading", "EXAM_LOCKED")


async def create_exam(body: CreateExamRequest, user: dict) -> dict:
    payload = body.model_dump(exclude_none=True)
    payload["created_by"] = user["id"]
    exam_db = Exam(**{**payload, "status": ExamStatus.draft})
    exam_db.recalculate_total_marks()
    await exam_db.insert()
    logger.info("Exam created", title=exam_db.title, by=user.get("email"))
    return {"success": True, "data": exam_db.to_dict()}


@transactional
async def update_exam(exam_id: str, body: UpdateExamRequest, user: dict) -> dict:
    payload = {
        k: v for k, v in body.model_dump(exclude_none=True).items() if v is not None
    }
    exam_db = await Exam.get(exam_id, lock=True)
    if not exam_db:
        raise _not_found()
    await ensure_editable(exam_db)

    if "status" in payload:
        payload["status"] = ExamStatus(payload["status"])
    for k, v in payload.items():
        if k == "questions":
            setattr(exam_db, k, [ExamQuestion(**q) for q in v])
        elif k == "proctor_settings":
            setattr(exam_db, k, ProctorSettings(**v))
        else:
            setattr(exam_db, k, v)
    exam_db.updated_at = datetime.now(UTC)
    exam_db.recalculate_total_marks()
    validate_published_exam(exam_db)
    await exam_db.save()
    return {"success": True, "data": exam_db.to_dict()}


@transactional
async def publish_exam(exam_id: str, user: dict) -> dict:
    exam_db = await Exam.get(exam_id, lock=True)
    if not exam_db:
        raise _not_found()
    if not exam_db.questions:
        raise _bad_request(
            "Add at least one question before publishing", "NO_QUESTIONS"
        )
    exam_db.status = ExamStatus.scheduled
    exam_db.updated_at = datetime.now(UTC)
    validate_published_exam(exam_db)
    await exam_db.save()
    logger.info("Exam published", title=exam_db.title)
    return {"success": True, "data": exam_db.to_dict()}


@transactional
async def update_exam_status(exam_id: str, new_status: str, user: dict) -> dict:
    exam_db = await Exam.get(exam_id, lock=True)
    if not exam_db:
        raise _not_found()
    if new_status in ("scheduled", "live") and not exam_db.questions:
        raise _bad_request(
            "Add at least one question before going live", "NO_QUESTIONS"
        )

    if new_status in ("ended", "cancelled"):
        exam_db.ends_at = datetime.now(UTC)
    exam_db.status = ExamStatus(new_status)
    exam_db.updated_at = datetime.now(UTC)
    validate_published_exam(exam_db)
    await exam_db.save()
    logger.info("Exam status updated", title=exam_db.title, status=new_status)
    return {"success": True, "data": exam_db.to_dict()}


@transactional
async def delete_exam(exam_id: str, user: dict) -> dict:
    exam_db = await Exam.get(exam_id, lock=True)
    if not exam_db:
        raise _not_found()
    if exam_db.status == ExamStatus.live:
        raise _bad_request("Cannot delete a live exam", "EXAM_LIVE")
    await exam_db.delete()
    logger.info("Exam deleted", title=exam_db.title)
    return {"success": True, "message": "Exam deleted"}


@transactional
async def add_question(exam_id: str, body: QuestionIn, user: dict) -> dict:
    exam_db = await Exam.get(exam_id, lock=True)
    if not exam_db:
        raise _not_found()
    await ensure_editable(exam_db)
    question = ExamQuestion(**body.model_dump(exclude_none=True))
    exam_db.questions.append(question)
    exam_db.recalculate_total_marks()
    exam_db.updated_at = datetime.now(UTC)
    validate_published_exam(exam_db)
    await exam_db.save()
    return {
        "success": True,
        "data": _serialize_question(exam_db.questions[-1], include_answers=True),
    }


@transactional
async def update_question(exam_id: str, qid: str, body: QuestionIn, user: dict) -> dict:
    exam_db = await Exam.get(exam_id, lock=True)
    if not exam_db:
        raise _not_found()
    await ensure_editable(exam_db)
    q_obj = next(
        (q_item for q_item in exam_db.questions if str(q_item.id) == qid), None
    )
    if not q_obj:
        raise HTTPException(status_code=404, detail="Question not found")
    payload = body.model_dump(exclude_none=True)
    q_obj.text = payload["text"]
    q_obj.marks = payload["marks"]
    q_obj.difficulty = payload["difficulty"]
    q_obj.explanation = payload.get("explanation")
    q_obj.options = [ExamOption(**opt) for opt in payload["options"]]
    exam_db.recalculate_total_marks()
    exam_db.updated_at = datetime.now(UTC)
    validate_published_exam(exam_db)
    await exam_db.save()
    return {"success": True, "data": _serialize_question(q_obj, include_answers=True)}


@transactional
async def delete_question(exam_id: str, qid: str, user: dict) -> dict:
    exam_db = await Exam.get(exam_id, lock=True)
    if not exam_db:
        raise _not_found()
    await ensure_editable(exam_db)
    exam_db.questions = [q for q in exam_db.questions if str(q.id) != qid]
    exam_db.recalculate_total_marks()
    exam_db.updated_at = datetime.now(UTC)
    validate_published_exam(exam_db)
    await exam_db.save()
    return {"success": True, "message": "Question deleted"}
