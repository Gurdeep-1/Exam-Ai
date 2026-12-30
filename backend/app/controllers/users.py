"""
ExamAI — User controller (replaces userController.js).
list, get, update, delete, stats — admin-only except getUser.
"""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime
from typing import Optional

from fastapi import HTTPException

from app.database import transactional
from app.models.attempt import Attempt
from app.models.user import User


def _not_found() -> HTTPException:
    return HTTPException(
        status_code=404, detail="User not found", headers={"X-Error-Code": "NOT_FOUND"}
    )


async def get_users(
    user: dict,
    role: Optional[str] = None,
    page: int = 1,
    limit: int = 20,
    search: Optional[str] = None,
) -> dict:
    conditions = []
    params = []
    if role:
        conditions.append("role = %s")
        params.append(role)
    if search:
        conditions.append("(name ILIKE %s OR email ILIKE %s OR roll_number ILIKE %s OR phone ILIKE %s)")
        params.extend([f"%{search}%"] * 4)
    where = " AND ".join(conditions) or "TRUE"
    total = await User.count(where, params)
    users_db = await User.rows(
        where,
        (*params, limit, (page - 1) * limit),
        suffix="ORDER BY created_at DESC, id LIMIT %s OFFSET %s",
    )
    out = []
    for u in users_db:
        su = u.to_safe_dict()
        attempts = await Attempt.rows("student_id = %s", (u.id,))
        completed = [
            a
            for a in attempts
            if a.status.value in ("submitted", "auto_submitted")
        ]
        avg = (
            round(sum(a.percentage or 0 for a in completed) / len(completed))
            if completed
            else 0
        )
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

    u = await User.get(user_id)
    if not u:
        raise _not_found()
    return {"success": True, "data": u.to_safe_dict()}


@transactional
async def update_user(user_id: str, body: dict, current_user: dict) -> dict:
    allowed_map = {
        "name": "name",
        "institution": "institution",
        "isActive": "is_active",
        "is_active": "is_active",
    }

    u = await User.get(user_id, lock=True)
    if not u:
        raise _not_found()
    if u.role.value != "student":
        raise HTTPException(403, "Use the administrator account settings for staff")
    if u.is_active and body.get("isActive") is False:
        u.session_version += 1
    for k, v in body.items():
        if v is not None and k in allowed_map:
            setattr(u, allowed_map[k], v)
    u.updated_at = datetime.now(UTC)
    await u.save()
    return {"success": True, "data": u.to_safe_dict()}


async def delete_user(user_id: str) -> dict:
    u = await User.get(user_id)
    if not u:
        raise _not_found()
    if u.role.value != "student":
        raise HTTPException(403, "Only student accounts can be deleted here")
    await u.delete()
    return {"success": True, "message": "User deleted"}


async def get_user_stats() -> dict:
    total, students, admins, active = await asyncio.gather(
        User.count(),
        User.count("role = 'student'"),
        User.count("role IN ('admin', 'superadmin')"),
        Attempt.count("status = 'in_progress'"),
    )
    return {
        "success": True,
        "data": {
            "total": total,
            "students": students,
            "admins": admins,
            "activeInExam": active,
        },
    }
