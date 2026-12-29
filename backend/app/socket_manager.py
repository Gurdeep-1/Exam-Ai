"""
ExamAI — python-socketio server with JWT auth, camelCase events, and flag persistence.
Replaces server/sockets/index.js + server/utils/io.js.
"""
from __future__ import annotations

import asyncio
import time
import uuid
from datetime import UTC, datetime
from typing import Any, Dict, Optional, Set

import socketio  # type: ignore[import-untyped]
from jose import JWTError, jwt

from app.config import get_settings
from app.database import transactional
from app.logger import logger
from app.models.attempt import (
    Attempt,
    AttemptStatus,
    FlagSeverity,
    FlagType,
    ProctorFlag,
)
from app.models.exam import Exam
from app.models.user import User

sio = socketio.AsyncServer(
    async_mode="asgi",
    cors_allowed_origins=[get_settings().client_url],
    ping_timeout=60,
    ping_interval=25,
    logger=False,
    engineio_logger=False,
)

# State maps scoped per exam
_exam_rooms: Dict[str, Set[str]] = {}               # examId -> set of socket IDs
_exam_student_statuses: Dict[str, Dict[str, Any]] = {}  # examId -> {studentId: status_entry}


_watchers: dict[str, asyncio.Task] = {}


async def socket_authorized(payload: dict) -> bool:
    if payload.get("exp", 0) <= time.time():
        return False
    user = await User.get(payload.get("id"))
    return bool(user and user.is_active and user.role.value == payload.get("role")
                and user.session_version == payload.get("version"))


async def watch_session(sid: str, payload: dict):
    try:
        while True:
            await asyncio.sleep(max(0, min(30, payload["exp"] - time.time())))
            if not await socket_authorized(payload):
                break
    except Exception:
        logger.exception("Could not revalidate socket session")
    await sio.disconnect(sid)


def get_io() -> socketio.AsyncServer:
    """Global accessor used by controllers to emit events."""
    return sio


@sio.event
async def connect(sid: str, environ: dict, auth: Optional[dict] = None) -> bool:
    settings = get_settings()
    token: Optional[str] = None

    if auth:
        token = auth.get("token")
    if not token:
        raw = environ.get("HTTP_AUTHORIZATION", "")
        if raw.startswith("Bearer "):
            token = raw[7:]

    if not token:
        logger.warning("Socket.IO: connection rejected — no token", sid=sid)
        return False

    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
        if payload.get("type") == "refresh":
            return False
        if not await socket_authorized(payload):
            return False
        await sio.save_session(sid, {"user": payload})
        _watchers[sid] = asyncio.create_task(watch_session(sid, payload))
        logger.info("Socket connected", name=payload.get("name"), role=payload.get("role"), sid=sid)
        return True
    except JWTError as exc:
        logger.warning("Socket.IO: invalid token", sid=sid, error=str(exc))
        return False


@sio.event
async def disconnect(sid: str) -> None:
    watcher = _watchers.pop(sid, None)
    if watcher and watcher is not asyncio.current_task():
        watcher.cancel()
    session = await sio.get_session(sid)
    user = session.get("user", {}) if session else {}
    user_id = str(user.get("id", ""))
    name = user.get("name", "unknown")
    role = user.get("role", "unknown")

    logger.info("Socket disconnected", name=name, sid=sid)

    if role == "student":
        for exam_id, sockets in list(_exam_rooms.items()):
            if sid in sockets:
                sockets.discard(sid)
                if exam_id in _exam_student_statuses:
                    _exam_student_statuses[exam_id].pop(user_id, None)
                await sio.emit(
                    "proctor:student_leave",
                    {"studentId": user_id, "name": name, "timestamp": datetime.now(UTC).isoformat()},
                    room=f"admin:{exam_id}",
                )


# ── STUDENT events ────────────────────────────────────────

@sio.on("exam:join")
async def on_exam_join(sid: str, data: dict) -> None:
    session = await sio.get_session(sid)
    user = session.get("user", {})
    user_id = str(user.get("id", ""))
    name = user.get("name", "")
    if user.get("role") != "student":
        return

    exam_id = str(data.get("examId") or data.get("exam_id", ""))
    attempt_id = str(data.get("attemptId") or data.get("attempt_id", ""))

    attempt = await Attempt.get(attempt_id)
    if not attempt or attempt.status != AttemptStatus.in_progress or str(attempt.student_id) != user_id or str(attempt.exam_id) != exam_id:
        return

    await sio.enter_room(sid, f"exam:{exam_id}")
    await sio.enter_room(sid, f"student:{user_id}")

    _exam_rooms.setdefault(exam_id, set()).add(sid)
    _exam_student_statuses.setdefault(exam_id, {})[user_id] = {
        "faceDetected": "ok",
        "eyeContact": "ok",
        "audioNormal": "ok",
        "tabFocus": "ok",
        "flagCount": 0,
        "integrityScore": 100,
        "name": name,
        "attemptId": attempt_id,
        "lastSeen": datetime.now(UTC).isoformat(),
    }

    logger.info("Student joined exam", name=name, exam_id=exam_id)

    await sio.emit(
        "proctor:student_join",
        {
            "studentId": user_id,
            "name": name,
            "examId": exam_id,
            "attemptId": attempt_id,
            "timestamp": datetime.now(UTC).isoformat(),
        },
        room=f"admin:{exam_id}",
        skip_sid=sid,
    )


@sio.on("proctor:heartbeat")
async def on_proctor_heartbeat(sid: str, data: dict) -> None:
    session = await sio.get_session(sid)
    user = session.get("user", {})
    user_id = str(user.get("id", ""))
    name = user.get("name", "")
    if user.get("role") != "student":
        return

    status = data.get("status", {})
    now_iso = datetime.now(UTC).isoformat()

    rooms = sio.rooms(sid)
    for room in rooms:
        if isinstance(room, str) and room.startswith("exam:"):
            exam_id = room[5:]
            _exam_student_statuses.setdefault(exam_id, {})[user_id] = {
                **status,
                "name": name,
                "lastSeen": now_iso,
            }
            await sio.emit(
                "proctor:update",
                {
                    "studentId": user_id,
                    "name": name,
                    "status": status,
                    "timestamp": now_iso,
                },
                room=f"admin:{exam_id}",
                skip_sid=sid,
            )


@transactional
async def _persist_flag(exam_id: str, attempt_id: str, student_id: str, raw_flag: dict) -> dict:
    """Record a flag while holding the attempt row lock."""
    flag_type = raw_flag.get("type", "tab_switch")
    severity = raw_flag.get("severity", "medium")
    description = raw_flag.get("description", "")
    flag_id = uuid.uuid4().hex
    ts_iso = datetime.now(UTC).isoformat()


    attempt_db = await Attempt.get(attempt_id, lock=True)

    if not attempt_db or attempt_db.status != AttemptStatus.in_progress:
        return {}
    try:
        ft = FlagType(flag_type)
    except ValueError:
        ft = FlagType.tab_switch
    try:
        sev = FlagSeverity(severity)
    except ValueError:
        sev = FlagSeverity.medium

    pf = ProctorFlag(id=flag_id, type=ft, severity=sev, description=description)
    attempt_db.flags.append(pf)
    attempt_db.updated_at = datetime.now(UTC)

    exam_db = await Exam.get(exam_id)

    limit = exam_db.proctor_settings.auto_disqualify_on_flags if exam_db else 0
    if limit and len(attempt_db.flags) >= limit:
        if exam_db:
            attempt_db.compute_grade(exam_db, auto_submitted=True)
        attempt_db.status = AttemptStatus.disqualified
        attempt_db.submitted_at = datetime.now(UTC)
        await sio.emit(
            "exam:terminated",
            {"reason": f"Auto-disqualified after {limit} proctoring violations.", "timestamp": ts_iso},
            room=f"student:{student_id}",
        )
    await attempt_db.save()

    return {
        "id": flag_id,
        "attemptId": attempt_id,
        "studentId": student_id,
        "examId": exam_id,
        "type": flag_type,
        "severity": severity,
        "description": description,
        "timestamp": ts_iso,
        "resolved": False,
    }


@sio.on("proctor:flag")
async def on_proctor_flag(sid: str, data: dict) -> None:
    session = await sio.get_session(sid)
    user = session.get("user", {})
    user_id = str(user.get("id", ""))
    name = user.get("name", "")
    if user.get("role") != "student":
        return

    exam_id = str(data.get("examId") or data.get("exam_id", ""))
    attempt_id = str(data.get("attemptId") or data.get("attempt_id", ""))
    raw_flag = data.get("flag", {})

    attempt = await Attempt.get(attempt_id)
    if not attempt or attempt.status != AttemptStatus.in_progress or str(attempt.student_id) != user_id or str(attempt.exam_id) != exam_id:
        return

    saved_flag = await _persist_flag(exam_id, attempt_id, user_id, raw_flag)
    if not saved_flag:
        return
    logger.warning("Proctor flag raised", name=name, flag_type=saved_flag.get("type"), severity=saved_flag.get("severity"))

    await sio.emit(
        "proctor:flag",
        {
            "studentId": user_id,
            "name": name,
            "examId": exam_id,
            "attemptId": attempt_id,
            "flag": saved_flag,
            "timestamp": saved_flag["timestamp"],
        },
        room=f"admin:{exam_id}",
        skip_sid=sid,
    )


# ── ADMIN events ──────────────────────────────────────────

@sio.on("proctor:join")
async def on_proctor_join(sid: str, data: dict) -> None:
    session = await sio.get_session(sid)
    user = session.get("user", {})
    role = user.get("role", "")
    name = user.get("name", "")

    if role not in ("admin", "superadmin"):
        return

    exam_id = str(data.get("examId") or data.get("exam_id", ""))
    await sio.enter_room(sid, f"admin:{exam_id}")
    logger.info("Admin watching exam", name=name, exam_id=exam_id)

    snapshot = dict(_exam_student_statuses.get(exam_id, {}))
    await sio.emit(
        "proctor:snapshot",
        {"examId": exam_id, "snapshot": snapshot},
        to=sid,
    )


@sio.on("admin:warn_student")
async def on_admin_warn_student(sid: str, data: dict) -> None:
    session = await sio.get_session(sid)
    user = session.get("user", {})
    if user.get("role") not in ("admin", "superadmin"):
        return

    student_id = str(data.get("studentId") or data.get("student_id", ""))
    message = data.get("message", "Warning: Suspicious activity detected.")

    await sio.emit(
        "proctor:warning",
        {
            "message": message,
            "severity": "high",
            "timestamp": datetime.now(UTC).isoformat(),
        },
        room=f"student:{student_id}",
    )
    logger.warning("Admin warned student", student_id=student_id, message=message)


@sio.on("admin:terminate")
async def on_admin_terminate(sid: str, data: dict) -> None:
    session = await sio.get_session(sid)
    user = session.get("user", {})
    if user.get("role") not in ("admin", "superadmin"):
        return

    student_id = str(data.get("studentId") or data.get("student_id", ""))
    exam_id = str(data.get("examId") or data.get("exam_id", ""))
    reason = data.get("reason", "Your exam has been terminated by the administrator.")

    from app.controllers.proctor import terminate_student
    await terminate_student(student_id, exam_id, reason)
