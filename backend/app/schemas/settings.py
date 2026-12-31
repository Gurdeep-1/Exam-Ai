"""ExamAI — Platform settings schemas."""
from __future__ import annotations

import base64
import struct
from typing import Optional

from pydantic import Field, field_validator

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
    institution_name: Optional[str] = Field(None, max_length=200)
    institution_logo: Optional[str] = Field(None, max_length=87406)
    default_passing_marks: Optional[int] = Field(None, ge=0, le=100)
    max_exam_duration: Optional[int] = Field(None, ge=5, le=480)

    @field_validator("institution_logo")
    @classmethod
    def check_logo(cls, value: Optional[str]) -> Optional[str]:
        if not value:
            return value
        prefix = "data:image/png;base64,"
        if not value.startswith(prefix):
            raise ValueError("Use a PNG logo")
        raw = base64.b64decode(value[len(prefix):], validate=True)
        if not 33 <= len(raw) <= 65536 or not raw.startswith(b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"):
            raise ValueError("Use a PNG logo up to 64 KB")
        width, height = struct.unpack(">II", raw[16:24])
        if not (1 <= width <= 512 and 1 <= height <= 512):
            raise ValueError("Logo dimensions must be at most 512 by 512")
        return value
