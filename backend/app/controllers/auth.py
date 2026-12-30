"""
ExamAI — Auth controller (replaces authController.js).
"""

from __future__ import annotations

from asyncio import to_thread
from datetime import UTC, datetime, timedelta, timezone

from fastapi import HTTPException
from jose import JWTError, jwt

from app.config import get_settings
from app.database import transactional
from app.logger import logger
from app.middleware.login_limits import login_limits
from app.middleware.authenticator import verify_factor
from app.models.user import User, UserRole
from app.schemas.auth import (
    ChangePasswordRequest,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
)


def _sign_access_token(user: dict, version: int) -> str:
    settings = get_settings()
    expire_secs = settings.jwt_expire_seconds(settings.jwt_expires_in)
    payload = {
        "version": version,
        "id": user["id"],
        "name": user.get("name", ""),
        "email": user.get("email", ""),
        "role": user.get("role", "student"),
        "rollNumber": user.get("rollNumber"),
        "exp": int(
            (datetime.now(timezone.utc) + timedelta(seconds=expire_secs)).timestamp()
        ),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256")


def _sign_refresh_token(user_id: str, version: int) -> str:
    settings = get_settings()
    expire_secs = settings.jwt_expire_seconds(settings.jwt_refresh_expires_in)
    payload = {
        "version": version,
        "id": user_id,
        "type": "refresh",
        "exp": int(
            (datetime.now(timezone.utc) + timedelta(seconds=expire_secs)).timestamp()
        ),
    }
    return jwt.encode(payload, settings.jwt_refresh_secret, algorithm="HS256")


async def _find_user_by_id(user_id: str):

    return await User.get(user_id)


@transactional
async def login(body: LoginRequest, address: str) -> dict:
    student = body.role == "student"
    login_limits.check_network(address, student=student)
    ident = body.email.strip()
    if student:
        if "@" in ident:
            field, value = "email", ident.lower()
        elif ident.startswith("+"):
            field, value = "phone", ident
        else:
            field, value = "roll_number", ident
        user_db = await User.first(f"{field} = %s AND role = 'student'", (value,), lock=True)
    else:
        roles = ["superadmin"] if body.role == "superadmin" else ["admin", "superadmin"]
        user_db = await User.first("email = %s AND role = ANY(%s)", (ident.lower(), roles), lock=True)
    if student and user_db:
        # Email and roll number resolve to the same quota before password verification.
        login_limits.check_student(address, user_db.id)
    if not user_db or not await to_thread(user_db.verify_password, body.password):
        if student:
            login_limits.record_failure(address)
        raise HTTPException(
            status_code=401,
            detail="Invalid credentials",
            headers={"X-Error-Code": "INVALID_CREDENTIALS"},
        )
    if not user_db.is_active:
        raise HTTPException(
            status_code=403,
            detail="Account is deactivated",
            headers={"X-Error-Code": "ACCOUNT_INACTIVE"},
        )

    verify_factor(user_db, body.authenticator_code)
    return await start_session(user_db)


async def start_session(user_db: User) -> dict:
    user_db.last_login = datetime.now(UTC)
    await user_db.save()
    safe = user_db.to_safe_dict()
    logger.info("Login", user_id=user_db.id, role=user_db.role.value)
    return {
        "success": True,
        "data": {
            "user": safe,
            "token": _sign_access_token(safe, user_db.session_version),
            "refreshToken": _sign_refresh_token(safe["id"], user_db.session_version),
        },
    }


async def register(body: RegisterRequest) -> dict:
    existing = await User.find_by_email(body.email)
    if existing:
        raise HTTPException(
            status_code=409,
            detail="Email already registered",
            headers={"X-Error-Code": "EMAIL_EXISTS"},
        )
    user_db = User(
        name=body.name,
        email=body.email.lower(),
        password=body.password,
        role=UserRole(body.role),
        roll_number=body.roll_number,
        institution=body.institution,
    )
    await to_thread(user_db.hash_password)
    await user_db.insert()
    return {"success": True, "data": {"user": user_db.to_safe_dict()}}


async def refresh_token(body: RefreshRequest) -> dict:
    settings = get_settings()
    try:
        payload = jwt.decode(
            body.refresh_token, settings.jwt_refresh_secret, algorithms=["HS256"]
        )
    except JWTError:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired refresh token",
            headers={"X-Error-Code": "INVALID_REFRESH"},
        )

    user_id = str(payload.get("id", ""))
    if payload.get("type") != "refresh":
        raise HTTPException(
            status_code=401,
            detail="Invalid refresh token",
            headers={"X-Error-Code": "INVALID_REFRESH"},
        )
    user_db = await _find_user_by_id(user_id)
    if not user_db or not user_db.is_active or payload.get("version") != user_db.session_version:
        raise HTTPException(
            status_code=401,
            detail="Account unavailable",
            headers={"X-Error-Code": "ACCOUNT_INACTIVE"},
        )
    safe = user_db.to_safe_dict()

    return {
        "success": True,
        "data": {
            "user": safe,
            "token": _sign_access_token(safe, user_db.session_version),
            "refreshToken": _sign_refresh_token(safe["id"], user_db.session_version),
        },
    }


@transactional
async def logout(current_user: dict) -> dict:
    user = await User.get(current_user["id"], lock=True)
    if user and user.session_version == current_user.get("version"):
        user.session_version += 1
        await user.save()
    logger.info("Logout", email=current_user.get("email"))
    return {"success": True, "message": "Logged out successfully"}


async def get_me(current_user: dict) -> dict:
    user_db = await User.get(current_user["id"])
    if not user_db:
        raise HTTPException(status_code=404, detail="User not found")
    return {"success": True, "data": user_db.to_safe_dict()}


@transactional
async def change_password(body: ChangePasswordRequest, current_user: dict) -> dict:
    user_db = await User.get(current_user["id"], lock=True)
    if not user_db:
        raise HTTPException(status_code=404, detail="User not found")
    if not await to_thread(user_db.verify_password, body.current_password):
        raise HTTPException(
            status_code=400,
            detail="Current password is incorrect",
            headers={"X-Error-Code": "WRONG_PASSWORD"},
        )
    user_db.session_version += 1
    user_db.password = body.new_password
    await to_thread(user_db.hash_password)
    user_db.updated_at = datetime.now(UTC)
    await user_db.save()
    return {"success": True, "message": "Password changed successfully"}
