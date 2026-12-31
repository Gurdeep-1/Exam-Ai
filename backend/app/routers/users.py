"""ExamAI — Users router (replaces routes/users.js)."""
from typing import Optional

from fastapi import APIRouter, Depends, Query

from pydantic import Field

from app.controllers import users as ctrl
from app.database import connection
from app.middleware.auth import get_current_user, require_roles
from app.schemas import CamelModel

router = APIRouter(prefix="/users", tags=["users"])
_auth = Depends(get_current_user)
_admin = Depends(require_roles("admin", "superadmin"))


class UpdateUserBody(CamelModel):
    name: Optional[str] = Field(None, min_length=2, max_length=100)
    institution: Optional[str] = None
    department: Optional[str] = Field(None, max_length=100)
    semester: Optional[str] = Field(None, max_length=40)
    class_name: Optional[str] = Field(None, max_length=100)
    is_active: Optional[bool] = None


@router.get("")
async def get_users(
    role: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None, max_length=100),
    user: dict = _admin,
):
    return await ctrl.get_users(user, role, page, limit, search)


@router.get("/stats", dependencies=[_admin])
async def get_user_stats():
    return await ctrl.get_user_stats()


@router.get("/roster", dependencies=[_admin])
async def roster():
    # Keep the exam picker independent of the per-student statistics queries.
    async with connection() as conn:
        cursor = await conn.execute("""
            SELECT id, name, roll_number AS "rollNumber", institution, department, semester, class_name AS "className", coalesce(email, phone) AS contact
            FROM users WHERE role='student' AND is_active ORDER BY name, id
        """)
        return {"success": True, "data": await cursor.fetchall()}


@router.get("/{user_id}")
async def get_user(user_id: str, current_user: dict = _auth):
    return await ctrl.get_user(user_id, current_user)


@router.put("/{user_id}")
async def update_user(user_id: str, body: UpdateUserBody, user: dict = _admin):
    return await ctrl.update_user(user_id, body.model_dump(by_alias=True, exclude_none=True), user)


@router.delete("/{user_id}", dependencies=[Depends(require_roles("superadmin"))])
async def delete_user(user_id: str):
    return await ctrl.delete_user(user_id)
