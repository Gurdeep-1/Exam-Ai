"""ExamAI Exam model."""
from __future__ import annotations

from datetime import UTC, datetime
from enum import Enum
from typing import Any, List, Optional
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field

from app.models.record import Record


class ExamStatus(str, Enum):
    draft = "draft"
    scheduled = "scheduled"
    live = "live"
    ended = "ended"
    cancelled = "cancelled"


class Difficulty(str, Enum):
    easy = "easy"
    medium = "medium"
    hard = "hard"


class ExamOption(BaseModel):
    id: Optional[str] = Field(default_factory=lambda: uuid4().hex)
    text: str
    is_correct: bool = False

    model_config = ConfigDict(populate_by_name=True)


class ExamQuestion(BaseModel):
    id: Optional[str] = Field(default_factory=lambda: uuid4().hex)
    text: str
    options: List[ExamOption] = Field(..., min_length=4, max_length=4)
    marks: int = Field(default=4, ge=1)
    difficulty: Difficulty = Difficulty.medium
    explanation: Optional[str] = None

    model_config = ConfigDict(populate_by_name=True)


class ProctorSettings(BaseModel):
    face_detection: bool = True
    eye_tracking: bool = True
    tab_switch_detection: bool = True
    audio_monitoring: bool = True
    copy_paste_blocking: bool = True
    screenshot_block: bool = False
    review_after_flags: int = 3
    auto_disqualify_on_flags: int = 0
    allowed_faces: int = 1


def _serialize_question(q: ExamQuestion, include_answers: bool = True) -> dict:
    opts = []
    for o in q.options:
        item = {"id": str(o.id), "text": o.text}
        if include_answers:
            item["isCorrect"] = bool(o.is_correct)
        opts.append(item)
    return {
        "id": str(q.id),
        "text": q.text,
        "options": opts,
        "marks": q.marks,
        "difficulty": q.difficulty.value if isinstance(q.difficulty, Enum) else q.difficulty,
        **({"explanation": q.explanation} if include_answers else {}),
    }


def _serialize_proctor_settings(ps: ProctorSettings) -> dict:
    return {
        "faceDetection": ps.face_detection,
        "eyeTracking": ps.eye_tracking,
        "tabSwitchDetection": ps.tab_switch_detection,
        "audioMonitoring": ps.audio_monitoring,
        "copyPasteBlocking": ps.copy_paste_blocking,
        "screenshotBlock": ps.screenshot_block,
        "reviewAfterFlags": ps.review_after_flags,
        "autoDisqualifyOnFlags": ps.auto_disqualify_on_flags,
        "allowedFaces": ps.allowed_faces,
    }


class Exam(Record):
    title: str = Field(..., min_length=3, max_length=200)
    subject: str
    grade: str
    description: Optional[str] = None
    duration: int = Field(..., ge=5, le=480)  # minutes
    shuffle_questions: bool = False
    shuffle_options: bool = False
    total_marks: int = 0
    passing_marks: int = Field(..., ge=0)
    scheduled_at: datetime
    ends_at: Optional[datetime] = None
    status: ExamStatus = ExamStatus.draft
    questions: List[ExamQuestion] = []
    allowed_students: List[Any] = []
    proctor_settings: ProctorSettings = Field(default_factory=ProctorSettings)
    created_by: Any
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(UTC))

    table = "exams"

    def recalculate_total_marks(self) -> None:
        self.total_marks = sum(q.marks for q in self.questions)

    def refresh_status(self) -> None:
        """Auto-update status based on current time."""
        now = datetime.now(UTC)
        if self.status == ExamStatus.scheduled and now >= self.scheduled_at:
            self.status = ExamStatus.live
        if self.status == ExamStatus.live and self.ends_at and now >= self.ends_at:
            self.status = ExamStatus.ended

    def student_summary(self) -> dict:
        data = self.to_student_view()
        data.pop("questions")
        return data

    def to_student_view(self) -> dict:
        """Strip correct-answer flags for students and serialize to camelCase."""
        d = self.to_dict()
        d.pop("allowedStudents", None)
        d["questions"] = [_serialize_question(q, include_answers=False) for q in self.questions]
        return d

    def to_dict(self) -> dict:
        return {
            "id": str(self.id),
            "title": self.title,
            "subject": self.subject,
            "grade": self.grade,
            "description": self.description,
            "duration": self.duration,
            "totalMarks": self.total_marks,
            "shuffleQuestions": self.shuffle_questions,
            "shuffleOptions": self.shuffle_options,
            "passingMarks": self.passing_marks,
            "scheduledAt": self.scheduled_at.isoformat() if self.scheduled_at else None,
            "endsAt": self.ends_at.isoformat() if self.ends_at else None,
            "status": self.status.value if isinstance(self.status, Enum) else self.status,
            "questions": [_serialize_question(q, include_answers=True) for q in self.questions],
            "allowedStudents": [str(s) for s in (self.allowed_students or [])],
            "proctorSettings": _serialize_proctor_settings(self.proctor_settings),
            "createdBy": str(self.created_by),
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }
