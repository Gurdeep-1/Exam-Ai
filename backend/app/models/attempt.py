"""ExamAI Attempt model."""
from __future__ import annotations

import uuid
from datetime import UTC, datetime, timezone
from enum import Enum
from typing import Any, List, Optional

from pydantic import BaseModel, Field

from app.models.record import Record


class AttemptStatus(str, Enum):
    not_started = "not_started"
    in_progress = "in_progress"
    submitted = "submitted"
    auto_submitted = "auto_submitted"
    disqualified = "disqualified"


class FlagType(str, Enum):
    multiple_faces = "multiple_faces"
    no_face = "no_face"
    tab_switch = "tab_switch"
    audio_spike = "audio_spike"
    eye_gaze = "eye_gaze"
    copy_attempt = "copy_attempt"
    fullscreen_exit = "fullscreen_exit"


class FlagSeverity(str, Enum):
    low = "low"
    medium = "medium"
    high = "high"


class Answer(BaseModel):
    question_id: str
    selected_option_id: Optional[str] = None
    marked_for_review: bool = False
    time_spent: int = 0


class ProctorFlag(BaseModel):
    id: str = Field(default_factory=lambda: uuid.uuid4().hex)
    type: FlagType
    severity: FlagSeverity = FlagSeverity.medium
    description: Optional[str] = None
    timestamp: datetime = Field(default_factory=lambda: datetime.now(UTC))
    resolved: bool = False


def _calc_grade(pct: float) -> str:
    if pct >= 90:
        return "A+"
    if pct >= 80:
        return "A"
    if pct >= 70:
        return "B+"
    if pct >= 60:
        return "B"
    if pct >= 50:
        return "C"
    return "F"


class Attempt(Record):
    exam_id: Any
    student_id: Any
    status: AttemptStatus = AttemptStatus.in_progress
    answers: List[Answer] = []
    started_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    submitted_at: Optional[datetime] = None
    time_remaining: int
    flags: List[ProctorFlag] = []
    score: Optional[float] = None
    percentage: Optional[float] = None
    grade: Optional[str] = None
    passed: Optional[bool] = None
    ip_address: Optional[str] = None
    browser_info: Optional[str] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    table = "attempts"

    def disqualify(self) -> None:
        """Preserve any raw marks, but never award a pass on termination."""
        self.status = AttemptStatus.disqualified
        self.passed = False
        self.updated_at = self.submitted_at = datetime.now(UTC)

    def compute_grade(self, exam: Any, auto_submitted: bool = False) -> None:
        """Grade the attempt using the exam's questions and correct answers."""
        if not exam or not exam.questions:
            self.score = 0.0
            self.percentage = 0.0
            self.passed = False
            self.grade = "F"
            self.submitted_at = datetime.now(UTC)
            self.status = AttemptStatus.auto_submitted if auto_submitted else AttemptStatus.submitted
            return

        score = 0.0
        total_marks = sum(q.marks for q in exam.questions)

        questions = {str(q.id): q for q in exam.questions}
        for answer in self.answers:
            question = questions.get(str(answer.question_id))
            if not question or not answer.selected_option_id:
                continue
            correct = next((o for o in question.options if o.is_correct), None)
            if correct and str(correct.id) == str(answer.selected_option_id):
                score += question.marks

        self.score = score
        self.percentage = round((score / total_marks) * 100, 2) if total_marks > 0 else 0.0
        self.passed = self.percentage >= exam.passing_marks
        self.grade = _calc_grade(self.percentage)
        self.submitted_at = datetime.now(UTC)
        self.status = AttemptStatus.auto_submitted if auto_submitted else AttemptStatus.submitted

    def to_dict(self) -> dict:
        def iso(value: Optional[datetime]) -> Optional[str]:
            if value is None:
                return None
            if value.tzinfo is None:
                value = value.replace(tzinfo=timezone.utc)
            return value.isoformat()

        return {
            "id": str(self.id),
            "examId": str(self.exam_id),
            "studentId": str(self.student_id),
            "status": self.status.value if isinstance(self.status, Enum) else self.status,
            "answers": [
                {
                    "questionId": a.question_id,
                    "selectedOptionId": a.selected_option_id,
                    "markedForReview": a.marked_for_review,
                    "timeSpent": a.time_spent,
                }
                for a in self.answers
            ],
            "startedAt": iso(self.started_at),
            "submittedAt": iso(self.submitted_at),
            "timeRemaining": self.time_remaining,
            "flags": [
                {
                    "id": f.id,
                    "attemptId": str(self.id),
                    "studentId": str(self.student_id),
                    "examId": str(self.exam_id),
                    "type": f.type.value if isinstance(f.type, Enum) else f.type,
                    "severity": f.severity.value if isinstance(f.severity, Enum) else f.severity,
                    "description": f.description or "",
                    "timestamp": f.timestamp.isoformat() if f.timestamp else None,
                    "resolved": f.resolved,
                }
                for f in self.flags
            ],
            "score": self.score,
            "percentage": self.percentage,
            "grade": self.grade,
            # Older rows can still hold the raw grade's pass value.
            "passed": False if self.status == AttemptStatus.disqualified else self.passed,
            "ipAddress": self.ip_address,
            "browserInfo": self.browser_info,
            "createdAt": iso(self.created_at),
            "updatedAt": iso(self.updated_at),
        }
