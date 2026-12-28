"""
ExamAI — Proctor controller (replaces proctorController.js).
getActiveSessions, getFlags, resolveFlag, warnStudent, terminateStudent
"""
from __future__ import annotations

from datetime import datetime
from typing import Any, List

from fastapi import HTTPException

from app.database import is_mongo_ready
from app.logger import logger
from app.socket_manager import get_io


def _id_variants(val: str) -> List[Any]:
    from beanie import PydanticObjectId

    variants: List[Any] = [val]
    try:
        variants.append(PydanticObjectId(val))
    except Exception:
        pass
    return variants


async def get_active_sessions(exam_id: str) -> dict:
    if not is_mongo_ready():
        from app.controllers.auth import _DEMO_USERS
        from app.utils.demo_attempt_store import get_demo_attempts_by_exam

        sessions = [a for a in get_demo_attempts_by_exam(exam_id) if a["status"] == "in_progress"]
        for s in sessions:
            u = next((x for x in _DEMO_USERS if x["id"] == s["studentId"]), None)
            if u:
                s["student"] = {"id": u["id"], "name": u["name"], "email": u["email"], "rollNumber": u.get("rollNumber")}
        return {"success": True, "data": sessions}

    from beanie import PydanticObjectId
    from app.models.attempt import Attempt
    from app.models.user import User

    sessions_db = await Attempt.find(
        {"exam_id": {"$in": _id_variants(exam_id)}, "status": "in_progress"}
    ).to_list()
    out = []
    for s in sessions_db:
        d = s.to_dict()
        try:
            u = await User.get(PydanticObjectId(str(s.student_id)))
            if u:
                d["student"] = {"id": str(u.id), "name": u.name, "email": u.email, "rollNumber": u.roll_number}
        except Exception:
            pass
        out.append(d)
    return {"success": True, "data": out}


async def get_flags(exam_id: str) -> dict:
    if not is_mongo_ready():
        from app.controllers.auth import _DEMO_USERS
        from app.utils.demo_attempt_store import get_demo_flags

        flags = get_demo_flags(None if exam_id == "all" else exam_id)
        for f in flags:
            u = next((x for x in _DEMO_USERS if x["id"] == f.get("studentId")), None)
            if u:
                f["studentName"] = u["name"]
        return {"success": True, "data": flags}

    from beanie import PydanticObjectId
    from app.models.attempt import Attempt
    from app.models.user import User

    query: dict = {"flags": {"$exists": True, "$ne": []}}
    if exam_id != "all":
        query["exam_id"] = {"$in": _id_variants(exam_id)}

    attempts = await Attempt.find(query).to_list()
    user_cache: dict[str, str] = {}
    flags = []
    for a in attempts:
        sid = str(a.student_id)
        if sid not in user_cache:
            try:
                u = await User.get(PydanticObjectId(sid))
                user_cache[sid] = u.name if u else sid
            except Exception:
                user_cache[sid] = sid
        for f in a.to_dict().get("flags", []):
            f["studentName"] = user_cache[sid]
            flags.append(f)

    flags.sort(key=lambda x: str(x.get("timestamp") or ""), reverse=True)
    return {"success": True, "data": flags}


async def resolve_flag(flag_id: str) -> dict:
    if not is_mongo_ready():
        from app.utils.demo_attempt_store import resolve_demo_flag

        if not resolve_demo_flag(flag_id):
            raise HTTPException(status_code=404, detail="Flag not found")
        return {"success": True, "message": "Flag resolved"}

    from app.models.attempt import Attempt

    attempts = await Attempt.find({"flags.id": flag_id}).to_list()
    if not attempts:
        raise HTTPException(status_code=404, detail="Flag not found")
    attempt = attempts[0]
    for flag in attempt.flags:
        if flag.id == flag_id:
            flag.resolved = True
    await attempt.save()
    return {"success": True, "message": "Flag resolved"}


async def warn_student(student_id: str, exam_id: str, message: str = "") -> dict:
    io = get_io()
    warning_msg = message or "Warning: Suspicious activity detected."
    await io.emit(
        "proctor:warning",
        {
            "message": warning_msg,
            "severity": "high",
            "timestamp": datetime.utcnow().isoformat(),
        },
        room=f"student:{student_id}",
    )
    logger.warning("Admin warned student", student_id=student_id, exam_id=exam_id, message=warning_msg)
    return {"success": True, "message": "Warning sent"}


async def terminate_student(student_id: str, exam_id: str, reason: str = "") -> dict:
    io = get_io()
    term_reason = reason or "Your exam has been terminated by the administrator."

    if not is_mongo_ready():
        from app.utils.demo_attempt_store import disqualify_demo_attempt

        disqualify_demo_attempt(exam_id, student_id)
        await io.emit(
            "exam:terminated",
            {"reason": term_reason, "timestamp": datetime.utcnow().isoformat()},
            room=f"student:{student_id}",
        )
        logger.warning("Admin terminated exam (demo)", student_id=student_id, exam_id=exam_id)
        return {"success": True, "message": "Exam terminated"}

    from app.models.attempt import Attempt

    await Attempt.find_one_and_update(
        {"exam_id": {"$in": _id_variants(exam_id)}, "student_id": {"$in": _id_variants(student_id)}},
        {"$set": {"status": "disqualified", "submitted_at": datetime.utcnow()}},
    )
    await io.emit(
        "exam:terminated",
        {"reason": term_reason, "timestamp": datetime.utcnow().isoformat()},
        room=f"student:{student_id}",
    )
    logger.warning("Admin terminated exam", student_id=student_id, exam_id=exam_id, reason=term_reason)
    return {"success": True, "message": "Exam terminated"}
