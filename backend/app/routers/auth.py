"""ExamAI — Auth router (replaces routes/auth.js)."""
from fastapi import APIRouter, Depends, Request
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.config import get_settings
from app.controllers import auth as ctrl
from app.middleware.auth import get_current_user, require_roles
from app.schemas.auth import (
    ChangePasswordRequest,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
)

router = APIRouter(prefix="/auth", tags=["auth"])
_settings = get_settings()
_auth_limiter = Limiter(key_func=get_remote_address)


@router.post("/login")
async def login(request: Request, body: LoginRequest):
    return await ctrl.login(body, get_remote_address(request))


@router.post("/register", status_code=201, dependencies=[Depends(require_roles("admin", "superadmin"))])
@_auth_limiter.limit(f"{_settings.rate_limit_auth_max}/15minutes")
async def register(request: Request, body: RegisterRequest):
    return await ctrl.register(body)


@router.post("/refresh")
async def refresh(body: RefreshRequest):
    return await ctrl.refresh_token(body)


@router.post("/logout")
async def logout(current_user: dict = Depends(get_current_user)):
    return await ctrl.logout(current_user)


@router.get("/me")
async def me(current_user: dict = Depends(get_current_user)):
    return await ctrl.get_me(current_user)


@router.patch("/change-password")
async def change_password(
    body: ChangePasswordRequest,
    current_user: dict = Depends(get_current_user),
):
    return await ctrl.change_password(body, current_user)
