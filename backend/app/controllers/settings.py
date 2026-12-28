"""ExamAI — Platform settings controller (MongoDB + in-memory demo fallback)."""
from __future__ import annotations

from fastapi import HTTPException

from app.database import is_mongo_ready
from app.schemas.settings import PlatformSettingsPayload

async def get_settings_data() -> dict:
    if not is_mongo_ready():
        raise HTTPException(status_code=503, detail="Database unavailable")

    from app.models.settings import PlatformSettings

    doc = await PlatformSettings.find_one({"key": "global"})
    if not doc:
        doc = PlatformSettings(key="global")
        await doc.insert()
    return {"success": True, "data": doc.to_dict()}


async def update_settings_data(body: PlatformSettingsPayload) -> dict:
    payload = body.model_dump(by_alias=True, exclude_none=True)

    if not is_mongo_ready():
        raise HTTPException(status_code=503, detail="Database unavailable")

    from app.models.settings import NotificationSettings, PlatformSettings, ProctorDefaults

    doc = await PlatformSettings.find_one({"key": "global"})
    if not doc:
        doc = PlatformSettings(key="global")

    if body.proctor:
        doc.proctor = ProctorDefaults(**body.proctor.model_dump())
    if body.notifications:
        doc.notifications = NotificationSettings(**body.notifications.model_dump())
    if body.institution_name is not None:
        doc.institution_name = body.institution_name
    if body.default_passing_marks is not None:
        doc.default_passing_marks = body.default_passing_marks
    if body.max_exam_duration is not None:
        doc.max_exam_duration = body.max_exam_duration
    doc.updated_at = datetime.utcnow()
    await doc.save()
    return {"success": True, "data": doc.to_dict()}
