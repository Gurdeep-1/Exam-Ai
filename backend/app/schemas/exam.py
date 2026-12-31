"""ExamAI — Exam request/response Pydantic schemas."""
from __future__ import annotations

from datetime import datetime
from typing import List, Literal, Optional

from pydantic import Field

from app.schemas import CamelModel


class OptionIn(CamelModel):
    id: Optional[str] = None
    text: str
    is_correct: bool = False


class QuestionIn(CamelModel):
    id: Optional[str] = None
    text: str
    options: List[OptionIn] = Field(..., min_length=4, max_length=4)
    marks: int = Field(default=4, ge=1)
    difficulty: Literal["easy", "medium", "hard"] = "medium"
    explanation: Optional[str] = None


class ProctorSettingsIn(CamelModel):
    face_detection: bool = True
    eye_tracking: bool = True
    tab_switch_detection: bool = True
    audio_monitoring: bool = True
    copy_paste_blocking: bool = True
    screenshot_block: bool = False
    review_after_flags: int = Field(3, ge=1, le=100)
    auto_disqualify_on_flags: int = Field(0, ge=0)
    allowed_faces: int = Field(1, ge=1)


class CreateExamRequest(CamelModel):
    shuffle_questions: bool = False
    shuffle_options: bool = False
    title: str = Field(..., min_length=3, max_length=200)
    subject: str = Field(..., min_length=1)
    grade: str = Field(..., min_length=1)
    description: Optional[str] = None
    duration: int = Field(..., ge=5, le=480)
    passing_marks: int = Field(..., ge=0, le=100)
    scheduled_at: datetime
    ends_at: Optional[datetime] = None
    questions: Optional[List[QuestionIn]] = []
    allowed_students: Optional[List[str]] = []
    proctor_settings: Optional[ProctorSettingsIn] = None


class UpdateExamRequest(CamelModel):
    shuffle_questions: Optional[bool] = None
    shuffle_options: Optional[bool] = None
    title: Optional[str] = Field(None, min_length=3, max_length=200)
    subject: Optional[str] = None
    grade: Optional[str] = None
    description: Optional[str] = None
    duration: Optional[int] = Field(None, ge=5, le=480)
    passing_marks: Optional[int] = Field(None, ge=0, le=100)
    scheduled_at: Optional[datetime] = None
    ends_at: Optional[datetime] = None
    status: Optional[Literal["draft", "scheduled", "live", "ended", "cancelled"]] = None
    questions: Optional[List[QuestionIn]] = None
    allowed_students: Optional[List[str]] = None
    proctor_settings: Optional[ProctorSettingsIn] = None
