"""
ExamAI — Exam controller (replaces examController.js).
Full parity: list, get, create, update, publish, delete, add/update/delete questions.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, Optional

from fastapi import HTTPException

from app.database import is_mongo_ready
from app.logger import logger
from app.schemas.exam import CreateExamRequest, QuestionIn, UpdateExamRequest
from app.utils.demo_exam_store import (
    add_demo_question,
    create_demo_exam,
    delete_demo_exam,
    delete_demo_question,
    get_demo_exam_by_id,
    get_demo_exam_collection,
    get_demo_exam_stats,
    publish_demo_exam,
    to_student_view,
    update_demo_exam,
    update_demo_question,
)


def _not_found(msg: str = "Exam not found") -> HTTPException:
    return HTTPException(status_code=404, detail=msg, headers={"X-Error-Code": "NOT_FOUND"})


def _forbidden(msg: str) -> HTTPException:
    return HTTPException(status_code=403, detail=msg, headers={"X-Error-Code": "FORBIDDEN"})


def _bad_request(msg: str, code: str = "BAD_REQUEST") -> HTTPException:
    return HTTPException(status_code=400, detail=msg, headers={"X-Error-Code": code})


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _exam_is_open(status: str, scheduled_at: datetime, ends_at: Optional[datetime]) -> bool:
    now = datetime.now(timezone.utc)
    return status in ("live", "scheduled") and _as_utc(scheduled_at) <= now and (ends_at is None or _as_utc(ends_at) > now)


async def get_exams(
    user: dict,
    status_filter: Optional[str] = None,
    page: int = 1,
    limit: int = 20,
) -> dict:
    page = max(1, page)
    limit = max(1, limit)

    if not is_mongo_ready():
        exams = get_demo_exam_collection()
        if user["role"] == "student":
            exams = [to_student_view(e) for e in exams if e["status"] in ("scheduled", "live")]
        elif status_filter:
            exams = [e for e in exams if e["status"] == status_filter]

        total = len(exams)
        paged = exams[(page - 1) * limit: page * limit]
        return {
            "success": True,
            "data": {
                "data": paged,
                "total": total,
                "page": page,
                "limit": limit,
                "totalPages": max(1, -(-total // limit)),
            },
        }

    from app.models.exam import Exam

    filt: Dict[str, Any] = {}
    if user["role"] == "student":
        filt["status"] = {"$in": ["scheduled", "live"]}
    elif status_filter:
        filt["status"] = status_filter

    total = await Exam.find(filt).count()
    exams_db = (
        await Exam.find(filt)
        .sort("-scheduled_at")
        .skip((page - 1) * limit)
        .limit(limit)
        .to_list()
    )
    serialized = [
        e.to_student_view() if user["role"] == "student" else e.to_dict()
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
    if not is_mongo_ready():
        return {"success": True, "data": get_demo_exam_stats()}

    from app.models.attempt import Attempt
    from app.models.exam import Exam

    active = await Exam.find({"status": "live"}).count()
    total = await Exam.count()
    students = await Attempt.find({"status": "in_progress"}).count()
    return {"success": True, "data": {"activeExams": active, "totalExams": total, "studentsOnline": students}}


async def get_exam(exam_id: str, user: dict) -> dict:
    if not is_mongo_ready():
        exam = get_demo_exam_by_id(exam_id)
        if not exam:
            raise _not_found()
        if user["role"] == "student":
            allowed = exam.get("allowedStudents", [])
            if allowed and user["id"] not in [str(a) for a in allowed]:
                raise _forbidden("You are not enrolled in this exam")
            return {"success": True, "data": to_student_view(exam)}
        return {"success": True, "data": exam}

    from beanie import PydanticObjectId
    from app.models.exam import Exam

    try:
        exam_db = await Exam.get(PydanticObjectId(exam_id))
    except Exception:
        exam_db = None
    if not exam_db:
        raise _not_found()

    if user["role"] == "student":
        allowed = exam_db.allowed_students or []
        if allowed and user["id"] not in [str(a) for a in allowed]:
            raise _forbidden("You are not enrolled in this exam")
        return {"success": True, "data": exam_db.to_student_view()}

    return {"success": True, "data": exam_db.to_dict()}


async def get_exam_for_student(exam_id: str, user: dict) -> dict:
    if not is_mongo_ready():
        exam = get_demo_exam_by_id(exam_id)
        if not exam:
            raise _not_found()
        if not _exam_is_open(exam["status"], datetime.fromisoformat(exam["scheduledAt"].replace("Z", "+00:00")), datetime.fromisoformat(exam["endsAt"].replace("Z", "+00:00")) if exam.get("endsAt") else None):
            raise HTTPException(
                status_code=403,
                detail="This exam is not currently available",
                headers={"X-Error-Code": "EXAM_NOT_AVAILABLE"},
            )
        allowed = exam.get("allowedStudents", [])
        if allowed and user["id"] not in [str(x) for x in allowed]:
            raise _forbidden("You are not enrolled in this exam")
        return {"success": True, "data": to_student_view(exam)}

    from beanie import PydanticObjectId
    from app.models.exam import Exam

    try:
        exam_db = await Exam.get(PydanticObjectId(exam_id))
    except Exception:
        exam_db = None
    if not exam_db:
        raise _not_found()
    if not _exam_is_open(exam_db.status.value, exam_db.scheduled_at, exam_db.ends_at):
        raise HTTPException(status_code=403, detail="This exam is not currently available")
    allowed = exam_db.allowed_students or []
    if allowed and user["id"] not in [str(x) for x in allowed]:
        raise _forbidden("You are not enrolled in this exam")
    return {"success": True, "data": exam_db.to_student_view()}


async def create_exam(body: CreateExamRequest, user: dict) -> dict:
    if not is_mongo_ready():
        payload = body.model_dump(by_alias=True)
        payload["createdBy"] = user["id"]
        exam = create_demo_exam(payload)
        logger.info("Exam created (demo)", title=exam["title"], by=user.get("email"))
        return {"success": True, "data": exam}

    from app.models.exam import Exam, ExamStatus

    payload = body.model_dump(exclude_none=True)
    payload["created_by"] = user["id"]
    exam_db = Exam(**{**payload, "status": ExamStatus.draft})
    exam_db.recalculate_total_marks()
    await exam_db.insert()
    logger.info("Exam created", title=exam_db.title, by=user.get("email"))
    return {"success": True, "data": exam_db.to_dict()}


async def update_exam(exam_id: str, body: UpdateExamRequest, user: dict) -> dict:
    if not is_mongo_ready():
        payload = {k: v for k, v in body.model_dump(by_alias=True).items() if v is not None}
        existing = get_demo_exam_by_id(exam_id)
        if not existing:
            raise _not_found()
        if existing["status"] in ("live", "ended"):
            raise _bad_request("Cannot edit a live or ended exam", "EXAM_LOCKED")
        exam = update_demo_exam(exam_id, payload)
        return {"success": True, "data": exam}

    from beanie import PydanticObjectId
    from app.models.exam import Exam, ExamQuestion, ProctorSettings

    payload = {k: v for k, v in body.model_dump().items() if v is not None}
    try:
        exam_db = await Exam.get(PydanticObjectId(exam_id))
    except Exception:
        exam_db = None
    if not exam_db:
        raise _not_found()
    if exam_db.status.value in ("live", "ended"):
        raise _bad_request("Cannot edit a live or ended exam", "EXAM_LOCKED")

    for k, v in payload.items():
        if k == "questions":
            setattr(exam_db, k, [ExamQuestion(**q) for q in v])
        elif k == "proctor_settings":
            setattr(exam_db, k, ProctorSettings(**v))
        else:
            setattr(exam_db, k, v)
    exam_db.updated_at = datetime.utcnow()
    exam_db.recalculate_total_marks()
    await exam_db.save()
    return {"success": True, "data": exam_db.to_dict()}


async def publish_exam(exam_id: str, user: dict) -> dict:
    if not is_mongo_ready():
        existing = get_demo_exam_by_id(exam_id)
        if not existing:
            raise _not_found()
        if not existing.get("questions"):
            raise _bad_request("Add at least one question before publishing", "NO_QUESTIONS")
        exam = publish_demo_exam(exam_id)
        logger.info("Exam published (demo)", title=exam["title"] if exam else exam_id)
        return {"success": True, "data": exam}

    from beanie import PydanticObjectId
    from app.models.exam import Exam, ExamStatus

    try:
        exam_db = await Exam.get(PydanticObjectId(exam_id))
    except Exception:
        exam_db = None
    if not exam_db:
        raise _not_found()
    if not exam_db.questions:
        raise _bad_request("Add at least one question before publishing", "NO_QUESTIONS")
    exam_db.status = ExamStatus.scheduled
    exam_db.updated_at = datetime.utcnow()
    await exam_db.save()
    logger.info("Exam published", title=exam_db.title)
    return {"success": True, "data": exam_db.to_dict()}


async def update_exam_status(exam_id: str, new_status: str, user: dict) -> dict:
    if new_status in ("scheduled", "live"):
        if not is_mongo_ready():
            existing = get_demo_exam_by_id(exam_id)
            if not existing:
                raise _not_found()
            if not existing.get("questions"):
                raise _bad_request("Add at least one question before going live", "NO_QUESTIONS")

    if not is_mongo_ready():
        exam = update_demo_exam(exam_id, {"status": new_status})
        if not exam:
            raise _not_found()
        logger.info("Exam status updated (demo)", title=exam["title"], status=new_status)
        return {"success": True, "data": exam}

    from beanie import PydanticObjectId
    from app.models.exam import Exam, ExamStatus

    try:
        exam_db = await Exam.get(PydanticObjectId(exam_id))
    except Exception:
        exam_db = None
    if not exam_db:
        raise _not_found()
    if new_status in ("scheduled", "live") and not exam_db.questions:
        raise _bad_request("Add at least one question before going live", "NO_QUESTIONS")

    exam_db.status = ExamStatus(new_status)
    exam_db.updated_at = datetime.utcnow()
    await exam_db.save()
    logger.info("Exam status updated", title=exam_db.title, status=new_status)
    return {"success": True, "data": exam_db.to_dict()}


async def delete_exam(exam_id: str, user: dict) -> dict:
    if not is_mongo_ready():
        existing = get_demo_exam_by_id(exam_id)
        if not existing:
            raise _not_found()
        if existing["status"] == "live":
            raise _bad_request("Cannot delete a live exam", "EXAM_LIVE")
        exam = delete_demo_exam(exam_id)
        logger.info("Exam deleted (demo)", title=exam["title"] if exam else exam_id)
        return {"success": True, "message": "Exam deleted"}

    from beanie import PydanticObjectId
    from app.models.exam import Exam, ExamStatus

    try:
        exam_db = await Exam.get(PydanticObjectId(exam_id))
    except Exception:
        exam_db = None
    if not exam_db:
        raise _not_found()
    if exam_db.status == ExamStatus.live:
        raise _bad_request("Cannot delete a live exam", "EXAM_LIVE")
    await exam_db.delete()
    logger.info("Exam deleted", title=exam_db.title)
    return {"success": True, "message": "Exam deleted"}


async def add_question(exam_id: str, body: QuestionIn, user: dict) -> dict:
    if not is_mongo_ready():
        exam = add_demo_question(exam_id, body.model_dump(by_alias=True))
        if not exam:
            raise _not_found()
        return {"success": True, "data": exam["questions"][-1]}

    from beanie import PydanticObjectId
    from app.models.exam import Exam, ExamQuestion, _serialize_question

    try:
        exam_db = await Exam.get(PydanticObjectId(exam_id))
    except Exception:
        exam_db = None
    if not exam_db:
        raise _not_found()
    question = ExamQuestion(**body.model_dump())
    exam_db.questions.append(question)
    exam_db.recalculate_total_marks()
    exam_db.updated_at = datetime.utcnow()
    await exam_db.save()
    return {"success": True, "data": _serialize_question(exam_db.questions[-1], include_answers=True)}


async def update_question(exam_id: str, qid: str, body: QuestionIn, user: dict) -> dict:
    if not is_mongo_ready():
        q = update_demo_question(exam_id, qid, body.model_dump(by_alias=True))
        if not q:
            raise HTTPException(status_code=404, detail="Question not found")
        return {"success": True, "data": q}

    from beanie import PydanticObjectId
    from app.models.exam import Exam, ExamOption, _serialize_question

    try:
        exam_db = await Exam.get(PydanticObjectId(exam_id))
    except Exception:
        exam_db = None
    if not exam_db:
        raise _not_found()
    q_obj = next((q_item for q_item in exam_db.questions if str(q_item.id) == qid), None)
    if not q_obj:
        raise HTTPException(status_code=404, detail="Question not found")
    payload = body.model_dump()
    q_obj.text = payload["text"]
    q_obj.marks = payload["marks"]
    q_obj.difficulty = payload["difficulty"]
    q_obj.explanation = payload.get("explanation")
    q_obj.options = [ExamOption(**opt) for opt in payload["options"]]
    exam_db.recalculate_total_marks()
    exam_db.updated_at = datetime.utcnow()
    await exam_db.save()
    return {"success": True, "data": _serialize_question(q_obj, include_answers=True)}


async def delete_question(exam_id: str, qid: str, user: dict) -> dict:
    if not is_mongo_ready():
        exam = delete_demo_question(exam_id, qid)
        if not exam:
            raise _not_found()
        return {"success": True, "message": "Question deleted"}

    from beanie import PydanticObjectId
    from app.models.exam import Exam

    try:
        exam_db = await Exam.get(PydanticObjectId(exam_id))
    except Exception:
        exam_db = None
    if not exam_db:
        raise _not_found()
    exam_db.questions = [q for q in exam_db.questions if str(q.id) != qid]
    exam_db.recalculate_total_marks()
    exam_db.updated_at = datetime.utcnow()
    await exam_db.save()
    return {"success": True, "message": "Question deleted"}
