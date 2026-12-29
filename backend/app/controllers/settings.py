"""ExamAI — Platform settings controller."""

from __future__ import annotations

from datetime import UTC, datetime

from app.database import transactional
from app.models.settings import NotificationSettings, PlatformSettings, ProctorDefaults
from app.schemas.settings import PlatformSettingsPayload


async def get_settings_data() -> dict:
    doc = await PlatformSettings.first("key = %s", ("global",))
    if not doc:
        raise RuntimeError("Global settings missing")
    return {"success": True, "data": doc.to_dict()}


@transactional
async def update_settings_data(body: PlatformSettingsPayload) -> dict:
    doc = await PlatformSettings.first("key = %s", ("global",), lock=True)
    if not doc:
        raise RuntimeError("Global settings missing")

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
    doc.updated_at = datetime.now(UTC)
    await doc.save()
    return {"success": True, "data": doc.to_dict()}
