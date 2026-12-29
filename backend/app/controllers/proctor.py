"""
ExamAI — Proctor controller (replaces proctorController.js).
getActiveSessions, getFlags, resolveFlag, warnStudent, terminateStudent
"""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import HTTPException
from psycopg.types.json import Jsonb

from app.database import transactional
from app.logger import logger
from app.models.attempt import Attempt, AttemptStatus
from app.models.user import User
from app.socket_manager import get_io


async def get_active_sessions(exam_id: str) -> dict:
    sessions_db = await Attempt.rows(
        "exam_id = %s AND status = 'in_progress'", (exam_id,)
    )
    out = []
    for s in sessions_db:
        d = s.to_dict()
        try:
            u = await User.get(str(s.student_id))
            if u:
                d["student"] = {
                    "id": str(u.id),
                    "name": u.name,
                    "email": u.email,
                    "rollNumber": u.roll_number,
                }
        except Exception:
            pass
        out.append(d)
    return {"success": True, "data": out}


async def get_flags(exam_id: str) -> dict:
    where = "flags <> '[]'"
    params = ()
    if exam_id != "all":
        where += " AND exam_id = %s"
        params = (exam_id,)
    attempts = await Attempt.rows(where, params)
    user_cache: dict[str, str] = {}
    flags = []
    for a in attempts:
        sid = str(a.student_id)
        if sid not in user_cache:
            try:
                u = await User.get(sid)
                user_cache[sid] = u.name if u else sid
            except Exception:
                user_cache[sid] = sid
        for f in a.to_dict().get("flags", []):
            f["studentName"] = user_cache[sid]
            flags.append(f)

    flags.sort(key=lambda x: str(x.get("timestamp") or ""), reverse=True)
    return {"success": True, "data": flags}


@transactional
async def resolve_flag(flag_id: str) -> dict:
    attempts = await Attempt.rows(
        "flags @> %s", (Jsonb([{"id": flag_id}]),), suffix="FOR UPDATE"
    )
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
            "timestamp": datetime.now(UTC).isoformat(),
        },
        room=f"student:{student_id}",
    )
    logger.warning(
        "Admin warned student",
        student_id=student_id,
        exam_id=exam_id,
        message=warning_msg,
    )
    return {"success": True, "message": "Warning sent"}


@transactional
async def terminate_student(student_id: str, exam_id: str, reason: str = "") -> dict:
    io = get_io()
    term_reason = reason or "Your exam has been terminated by the administrator."

    attempt = await Attempt.first(
        "exam_id = %s AND student_id = %s AND status = 'in_progress'",
        (exam_id, student_id),
        lock=True,
    )
    if not attempt:
        raise HTTPException(404, "Active attempt not found")
    attempt.status = AttemptStatus.disqualified
    attempt.submitted_at = datetime.now(UTC)
    await attempt.save()
    await io.emit(
        "exam:terminated",
        {"reason": term_reason, "timestamp": datetime.now(UTC).isoformat()},
        room=f"student:{student_id}",
    )
    logger.warning(
        "Admin terminated exam",
        student_id=student_id,
        exam_id=exam_id,
        reason=term_reason,
    )
    return {"success": True, "message": "Exam terminated"}
