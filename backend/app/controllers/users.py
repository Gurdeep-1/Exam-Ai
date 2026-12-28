"""
ExamAI — User controller (replaces userController.js).
list, get, update, delete, stats — admin-only except getUser.
"""
from __future__ import annotations

import asyncio
from datetime import datetime
from typing import Any, Optional

from fastapi import HTTPException

from app.database import is_mongo_ready


def _not_found() -> HTTPException:
    return HTTPException(status_code=404, detail="User not found", headers={"X-Error-Code": "NOT_FOUND"})


async def get_users(
    user: dict,
    role: Optional[str] = None,
    page: int = 1,
    limit: int = 20,
    search: Optional[str] = None,
) -> dict:
    if not is_mongo_ready():
        from app.controllers.auth import _DEMO_USERS
        from app.utils.demo_attempt_store import get_demo_attempts_by_student

        users = list(_DEMO_USERS)
        if role:
            users = [u for u in users if u.get("role") == role]
        if search:
            sl = search.lower()
            users = [
                u for u in users
                if sl in u.get("name", "").lower()
                or sl in u.get("email", "").lower()
                or sl in (u.get("rollNumber") or "").lower()
            ]
        safe = []
        for u in users:
            su = {k: v for k, v in u.items() if k != "password"}
            attempts = get_demo_attempts_by_student(u["id"])
            completed = [a for a in attempts if a["status"] in ("submitted", "auto_submitted", "disqualified")]
            avg = round(sum(a.get("percentage") or 0 for a in completed) / len(completed)) if completed else 0
            flags = sum(len(a.get("flags") or []) for a in attempts)
            su["stats"] = {
                "examsTaken": len(completed),
                "avgPercentage": avg,
                "integrityScore": max(0, 100 - flags * 10),
                "flagCount": flags,
            }
            safe.append(su)
        total = len(safe)
        paged = safe[(page - 1) * limit: page * limit]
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

    from app.models.attempt import Attempt
    from app.models.user import User

    filt: dict[str, Any] = {}
    if role:
        filt["role"] = role
    if search:
        filt["$or"] = [
            {"name": {"$regex": search, "$options": "i"}},
            {"email": {"$regex": search, "$options": "i"}},
            {"roll_number": {"$regex": search, "$options": "i"}},
        ]
    total = await User.find(filt).count()
    users_db = await User.find(filt).sort("-created_at").skip((page - 1) * limit).limit(limit).to_list()
    out = []
    for u in users_db:
        su = u.to_safe_dict()
        attempts = await Attempt.find({"student_id": str(u.id)}).to_list()
        completed = [a for a in attempts if a.status.value in ("submitted", "auto_submitted", "disqualified")]
        avg = round(sum(a.percentage or 0 for a in completed) / len(completed)) if completed else 0
        flags = sum(len(a.flags or []) for a in attempts)
        su["stats"] = {
            "examsTaken": len(completed),
            "avgPercentage": avg,
            "integrityScore": max(0, 100 - flags * 10),
            "flagCount": flags,
        }
        out.append(su)
    return {
        "success": True,
        "data": {
            "data": out,
            "total": total,
            "page": page,
            "limit": limit,
            "totalPages": max(1, -(-total // limit)),
        },
    }


async def get_user(user_id: str, current_user: dict) -> dict:
    if current_user["role"] == "student" and user_id != current_user["id"]:
        raise HTTPException(status_code=403, detail="Access denied")

    if not is_mongo_ready():
        from app.controllers.auth import _DEMO_USERS

        u = next((x for x in _DEMO_USERS if x["id"] == user_id), None)
        if not u:
            raise _not_found()
        return {"success": True, "data": {k: v for k, v in u.items() if k != "password"}}

    from beanie import PydanticObjectId
    from app.models.user import User

    try:
        u = await User.get(PydanticObjectId(user_id))
    except Exception:
        u = None
    if not u:
        raise _not_found()
    return {"success": True, "data": u.to_safe_dict()}


async def update_user(user_id: str, body: dict, current_user: dict) -> dict:
    allowed_map = {"name": "name", "institution": "institution", "isActive": "is_active", "is_active": "is_active"}
    if not is_mongo_ready():
        from app.controllers.auth import _DEMO_USERS

        u = next((x for x in _DEMO_USERS if x["id"] == user_id), None)
        if not u:
            raise _not_found()
        for k, v in body.items():
            if v is not None and k in allowed_map:
                demo_k = "isActive" if allowed_map[k] == "is_active" else allowed_map[k]
                u[demo_k] = v
        return {"success": True, "data": {k: v for k, v in u.items() if k != "password"}}

    from beanie import PydanticObjectId
    from app.models.user import User

    try:
        u = await User.get(PydanticObjectId(user_id))
    except Exception:
        u = None
    if not u:
        raise _not_found()
    for k, v in body.items():
        if v is not None and k in allowed_map:
            setattr(u, allowed_map[k], v)
    u.updated_at = datetime.utcnow()
    await u.save()
    return {"success": True, "data": u.to_safe_dict()}


async def delete_user(user_id: str) -> dict:
    if not is_mongo_ready():
        from app.controllers.auth import _DEMO_USERS

        idx = next((i for i, u in enumerate(_DEMO_USERS) if u["id"] == user_id), -1)
        if idx == -1:
            raise _not_found()
        _DEMO_USERS.pop(idx)
        return {"success": True, "message": "User deleted"}

    from beanie import PydanticObjectId
    from app.models.user import User

    try:
        u = await User.get(PydanticObjectId(user_id))
    except Exception:
        u = None
    if not u:
        raise _not_found()
    await u.delete()
    return {"success": True, "message": "User deleted"}


async def get_user_stats() -> dict:
    if not is_mongo_ready():
        from app.controllers.auth import _DEMO_USERS
        from app.utils.demo_attempt_store import count_active_demo_attempts

        total = len(_DEMO_USERS)
        students = sum(1 for u in _DEMO_USERS if u["role"] == "student")
        admins = sum(1 for u in _DEMO_USERS if u["role"] in ("admin", "superadmin"))
        return {
            "success": True,
            "data": {"total": total, "students": students, "admins": admins, "activeInExam": count_active_demo_attempts()},
        }

    from app.models.attempt import Attempt
    from app.models.user import User

    total, students, admins, active = await asyncio.gather(
        User.count(),
        User.find({"role": "student"}).count(),
        User.find({"role": {"$in": ["admin", "superadmin"]}}).count(),
        Attempt.find({"status": "in_progress"}).count(),
    )
    return {"success": True, "data": {"total": total, "students": students, "admins": admins, "activeInExam": active}}
