"""ExamAI — PlatformSettings Beanie document."""
from __future__ import annotations

from datetime import datetime

from beanie import Document
from pydantic import BaseModel, Field


class ProctorDefaults(BaseModel):
    face_detection: bool = True
    eye_tracking: bool = True
    tab_switch: bool = True
    audio_monitoring: bool = True
    copy_paste: bool = True
    auto_disqualify: bool = False
    screenshot_block: bool = True


class NotificationSettings(BaseModel):
    email_on_flag: bool = True
    email_on_submit: bool = False
    sms_alerts: bool = False
    dashboard_push: bool = True


class PlatformSettings(Document):
    key: str = "global"
    proctor: ProctorDefaults = Field(default_factory=ProctorDefaults)
    notifications: NotificationSettings = Field(default_factory=NotificationSettings)
    institution_name: str = ""
    default_passing_marks: int = 40
    max_exam_duration: int = 180
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "platform_settings"

    def to_dict(self) -> dict:
        return {
            "proctor": {
                "faceDetection": self.proctor.face_detection,
                "eyeTracking": self.proctor.eye_tracking,
                "tabSwitch": self.proctor.tab_switch,
                "audioMonitoring": self.proctor.audio_monitoring,
                "copyPaste": self.proctor.copy_paste,
                "autoDisqualify": self.proctor.auto_disqualify,
                "screenshotBlock": self.proctor.screenshot_block,
            },
            "notifications": {
                "emailOnFlag": self.notifications.email_on_flag,
                "emailOnSubmit": self.notifications.email_on_submit,
                "smsAlerts": self.notifications.sms_alerts,
                "dashboardPush": self.notifications.dashboard_push,
            },
            "institutionName": self.institution_name,
            "defaultPassingMarks": self.default_passing_marks,
            "maxExamDuration": self.max_exam_duration,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }
