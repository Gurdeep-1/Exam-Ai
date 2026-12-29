"""ExamAI — Platform settings schemas."""
from __future__ import annotations

from typing import Optional

from pydantic import Field

from app.schemas import CamelModel


class ProctorDefaultsSchema(CamelModel):
    face_detection: bool = True
    eye_tracking: bool = True
    tab_switch: bool = True
    audio_monitoring: bool = True
    copy_paste: bool = True
    auto_disqualify: bool = False
    screenshot_block: bool = True


class NotificationSettingsSchema(CamelModel):
    email_on_flag: bool = True
    email_on_submit: bool = False
    sms_alerts: bool = False
    dashboard_push: bool = True


class PlatformSettingsPayload(CamelModel):
    proctor: Optional[ProctorDefaultsSchema] = None
    notifications: Optional[NotificationSettingsSchema] = None
    institution_name: Optional[str] = Field(None, min_length=1, max_length=200)
    default_passing_marks: Optional[int] = Field(None, ge=0, le=100)
    max_exam_duration: Optional[int] = Field(None, ge=5, le=480)
