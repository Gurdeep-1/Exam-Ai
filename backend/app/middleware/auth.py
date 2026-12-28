"""
ExamAI — JWT authentication & RBAC for FastAPI.
Replaces server/middleware/auth.js.
"""
from __future__ import annotations

from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jose import jwt, JWTError

from app.config import get_settings

_bearer = HTTPBearer(auto_error=False)


def _decode_token(token: str) -> dict:
    settings = get_settings()
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
        return payload
    except JWTError as exc:
        msg = str(exc)
        if "expired" in msg.lower():
            raise HTTPException(status_code=401, detail="Token expired", headers={"X-Error-Code": "TOKEN_EXPIRED"})
        raise HTTPException(status_code=401, detail="Invalid token", headers={"X-Error-Code": "INVALID_TOKEN"})


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_bearer),
) -> dict:
    """Verify Bearer JWT → returns decoded payload as the 'user'."""
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No token provided",
            headers={"X-Error-Code": "NO_TOKEN"},
        )
    user = _decode_token(credentials.credentials)
    from app.database import is_mongo_ready
    if not is_mongo_ready():
        raise HTTPException(status_code=503, detail="Database unavailable", headers={"X-Error-Code": "DATABASE_UNAVAILABLE"})
    from app.controllers.auth import _find_mongo_user_by_id
    db_user = await _find_mongo_user_by_id(str(user.get("id", "")))
    if not db_user or not db_user.is_active or db_user.role.value != user.get("role"):
        raise HTTPException(status_code=401, detail="Account unavailable", headers={"X-Error-Code": "ACCOUNT_INACTIVE"})
    return user


async def optional_auth(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_bearer),
) -> Optional[dict]:
    """Attach user if token present; do NOT block if absent."""
    if not credentials or not credentials.credentials:
        return None
    try:
        return _decode_token(credentials.credentials)
    except HTTPException:
        return None


def require_roles(*roles: str):
    """
    FastAPI dependency factory for role-based access control.
    Usage: Depends(require_roles("admin", "superadmin"))
    """
    allowed = set(roles)

    async def _check(user: dict = Depends(get_current_user)) -> dict:
        if user.get("role") not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied. Required role: {' or '.join(allowed)}",
                headers={"X-Error-Code": "FORBIDDEN"},
            )
        return user

    return _check
