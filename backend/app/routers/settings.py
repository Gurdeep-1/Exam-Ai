"""ExamAI — Platform settings router."""
from fastapi import APIRouter, Depends

from app.controllers import settings as ctrl
from app.middleware.auth import get_current_user, require_roles
from app.schemas.settings import PlatformSettingsPayload

router = APIRouter(prefix="/settings", tags=["settings"])
_admin = Depends(require_roles("admin", "superadmin"))


@router.get("", dependencies=[_admin])
async def get_settings():
    return await ctrl.get_settings_data()


@router.put("", dependencies=[_admin])
async def update_settings(body: PlatformSettingsPayload):
    return await ctrl.update_settings_data(body)


@router.get("/branding", dependencies=[Depends(get_current_user)])
async def branding():
    return await ctrl.get_branding()
