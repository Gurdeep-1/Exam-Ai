"""ExamAI — Attempt request/response Pydantic schemas."""
from __future__ import annotations

from typing import Optional

from pydantic import Field

from app.schemas import CamelModel


class StartAttemptRequest(CamelModel):
    exam_id: str


class SaveAnswerRequest(CamelModel):
    question_id: str
    selected_option_id: Optional[str] = None
    marked_for_review: Optional[bool] = False
    time_spent: Optional[int] = Field(0, ge=0)
