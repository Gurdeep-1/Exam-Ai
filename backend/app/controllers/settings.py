"""ExamAI — Platform settings controller."""

from __future__ import annotations

from datetime import UTC, datetime

from app.database import connection, transactional
from app.notifications import configuration_issues
from app.models.settings import PlatformSettings
from app.models.user import User
from app.schemas.settings import PlatformSettingsPayload


async def describe(doc: PlatformSettings) -> dict:
    issues = configuration_issues()
    if "NOTIFICATION_EMAIL" in issues["email"] and await User.count(
        "notify_email AND is_active AND role IN ('admin', 'superadmin')"
    ):
        issues["email"].remove("NOTIFICATION_EMAIL")
    data = doc.to_dict()
    data["delivery"] = {channel: not fields for channel, fields in issues.items()}
    data["deliveryIssues"] = issues
    async with connection() as conn:
        cursor = await conn.execute("""
            SELECT channel, count(*) FILTER (WHERE tries < 4 OR due_at > now()) AS pending,
                   count(*) FILTER (WHERE tries >= 4 AND due_at <= now()) AS failed
            FROM notification_queue WHERE channel IN ('email', 'sms') GROUP BY channel
        """)
        data["deliveryQueue"] = {
            row["channel"]: {"pending": row["pending"], "failed": row["failed"]}
            for row in await cursor.fetchall()
        }
    return data


async def get_settings_data() -> dict:
    doc = await PlatformSettings.first("key = %s", ("global",))
    if not doc:
        raise RuntimeError("Global settings missing")
    return {"success": True, "data": await describe(doc)}


@transactional
async def update_settings_data(body: PlatformSettingsPayload) -> dict:
    doc = await PlatformSettings.first("key = %s", ("global",), lock=True)
    if not doc:
        raise RuntimeError("Global settings missing")

    if body.proctor:
        doc.proctor = doc.proctor.model_copy(update=body.proctor.model_dump(exclude_unset=True))
    if body.notifications:
        doc.notifications = doc.notifications.model_copy(update=body.notifications.model_dump(exclude_unset=True))
    if body.institution_name is not None:
        doc.institution_name = body.institution_name
    if body.institution_logo is not None:
        doc.institution_logo = body.institution_logo
    if body.default_passing_marks is not None:
        doc.default_passing_marks = body.default_passing_marks
    if body.max_exam_duration is not None:
        doc.max_exam_duration = body.max_exam_duration
    doc.updated_at = datetime.now(UTC)
    await doc.save()
    return {"success": True, "data": await describe(doc)}


async def get_branding() -> dict:
    doc = await PlatformSettings.first("key = %s", ("global",))
    if not doc:
        raise RuntimeError("Global settings missing")
    return {"success": True, "data": {
        "institutionName": doc.institution_name, "institutionLogo": doc.institution_logo,
    }}
