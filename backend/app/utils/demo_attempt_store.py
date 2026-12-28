"""
ExamAI — In-memory demo attempt store (replaces demoAttemptStore.js).
Thread-safe, used when MongoDB is unavailable. Serializes to camelCase.
"""
from __future__ import annotations

import copy
import threading
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app.utils.demo_exam_store import get_demo_exam_by_id


_lock = threading.Lock()

_DEMO_ATTEMPTS: List[Dict[str, Any]] = []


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


def _clone(attempt: Dict[str, Any]) -> Dict[str, Any]:
    return copy.deepcopy(attempt)


def find_demo_attempt(exam_id: str, student_id: str) -> Optional[Dict[str, Any]]:
    with _lock:
        a = next(
            (x for x in _DEMO_ATTEMPTS if x["examId"] == exam_id and x["studentId"] == student_id),
            None,
        )
        return _clone(a) if a else None


def get_demo_attempt_by_id(attempt_id: str) -> Optional[Dict[str, Any]]:
    with _lock:
        a = next((x for x in _DEMO_ATTEMPTS if x["id"] == attempt_id), None)
        return _clone(a) if a else None


def get_demo_attempts_by_student(student_id: str) -> List[Dict[str, Any]]:
    with _lock:
        results = sorted(
            [x for x in _DEMO_ATTEMPTS if x["studentId"] == student_id],
            key=lambda x: str(x.get("createdAt") or ""),
            reverse=True,
        )
        return [_clone(a) for a in results]


def get_demo_attempts_by_exam(exam_id: str) -> List[Dict[str, Any]]:
    with _lock:
        results = sorted(
            [x for x in _DEMO_ATTEMPTS if x["examId"] == exam_id],
            key=lambda x: x.get("score") or 0,
            reverse=True,
        )
        return [_clone(a) for a in results]


def get_all_demo_attempts() -> List[Dict[str, Any]]:
    with _lock:
        return [_clone(a) for a in _DEMO_ATTEMPTS]


def count_active_demo_attempts() -> int:
    with _lock:
        return sum(1 for a in _DEMO_ATTEMPTS if a["status"] == "in_progress")


def create_demo_attempt(
    exam_id: str,
    student_id: str,
    time_remaining: int,
    ip_address: Optional[str] = None,
    browser_info: Optional[str] = None,
) -> Dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat()
    attempt: Dict[str, Any] = {
        "id": str(uuid.uuid4()),
        "examId": exam_id,
        "studentId": student_id,
        "status": "in_progress",
        "answers": [],
        "startedAt": now,
        "submittedAt": None,
        "timeRemaining": time_remaining,
        "flags": [],
        "score": None,
        "percentage": None,
        "grade": None,
        "passed": None,
        "ipAddress": ip_address,
        "browserInfo": browser_info,
        "createdAt": now,
        "updatedAt": now,
    }
    with _lock:
        _DEMO_ATTEMPTS.append(attempt)
    return _clone(attempt)


def save_demo_answer(
    attempt_id: str,
    question_id: str,
    selected_option_id: Optional[str],
    marked_for_review: bool = False,
    time_spent: int = 0,
) -> Optional[Dict[str, Any]]:
    with _lock:
        attempt = next((x for x in _DEMO_ATTEMPTS if x["id"] == attempt_id), None)
        if not attempt:
            return None
        existing = next((a for a in attempt["answers"] if a["questionId"] == question_id), None)
        if existing:
            existing["selectedOptionId"] = selected_option_id
            existing["markedForReview"] = marked_for_review
            existing["timeSpent"] = time_spent
        else:
            attempt["answers"].append({
                "questionId": question_id,
                "selectedOptionId": selected_option_id,
                "markedForReview": marked_for_review,
                "timeSpent": time_spent,
            })
        attempt["updatedAt"] = datetime.utcnow().isoformat()
        return _clone(attempt)


def add_demo_flag(attempt_id: str, flag_data: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    with _lock:
        attempt = next((x for x in _DEMO_ATTEMPTS if x["id"] == attempt_id), None)
        if not attempt:
            return None
        flag = {
            "id": flag_data.get("id") or uuid.uuid4().hex,
            "attemptId": attempt_id,
            "studentId": attempt["studentId"],
            "examId": attempt["examId"],
            "type": flag_data.get("type", "tab_switch"),
            "severity": flag_data.get("severity", "medium"),
            "description": flag_data.get("description", ""),
            "timestamp": flag_data.get("timestamp") or datetime.utcnow().isoformat(),
            "resolved": False,
        }
        attempt["flags"].append(flag)
        attempt["updatedAt"] = datetime.utcnow().isoformat()
        return copy.deepcopy(flag)


def get_demo_flags(exam_id: Optional[str] = None) -> List[Dict[str, Any]]:
    with _lock:
        flags: List[Dict[str, Any]] = []
        for a in _DEMO_ATTEMPTS:
            if exam_id and a["examId"] != exam_id:
                continue
            for f in a.get("flags", []):
                flags.append(copy.deepcopy(f))
        flags.sort(key=lambda x: str(x.get("timestamp") or ""), reverse=True)
        return flags


def resolve_demo_flag(flag_id: str) -> bool:
    with _lock:
        for a in _DEMO_ATTEMPTS:
            for f in a.get("flags", []):
                if f.get("id") == flag_id:
                    f["resolved"] = True
                    return True
        return False


def disqualify_demo_attempt(exam_id: str, student_id: str) -> Optional[Dict[str, Any]]:
    with _lock:
        attempt = next(
            (x for x in _DEMO_ATTEMPTS if x["examId"] == exam_id and x["studentId"] == student_id),
            None,
        )
        if not attempt:
            return None
        attempt["status"] = "disqualified"
        attempt["submittedAt"] = datetime.utcnow().isoformat()
        attempt["updatedAt"] = attempt["submittedAt"]
        return _clone(attempt)


def submit_demo_attempt(attempt_id: str, auto_submitted: bool = False) -> Optional[Dict[str, Any]]:
    with _lock:
        attempt = next((x for x in _DEMO_ATTEMPTS if x["id"] == attempt_id), None)
        if not attempt:
            return None

        exam = get_demo_exam_by_id(attempt["examId"])
        if exam:
            score = 0.0
            total_marks = sum(q.get("marks", 4) for q in exam.get("questions", []))
            for answer in attempt["answers"]:
                question = next(
                    (q for q in exam["questions"] if q["id"] == answer["questionId"]),
                    None,
                )
                if not question or not answer.get("selectedOptionId"):
                    continue
                correct = next((o for o in question["options"] if o.get("isCorrect")), None)
                if correct and correct["id"] == answer["selectedOptionId"]:
                    score += question.get("marks", 4)
            pct = round((score / total_marks) * 100, 2) if total_marks > 0 else 0.0
            attempt["score"] = score
            attempt["percentage"] = pct
            attempt["passed"] = pct >= exam.get("passingMarks", 40)
            attempt["grade"] = _calc_grade(pct)

        attempt["submittedAt"] = datetime.utcnow().isoformat()
        attempt["status"] = "auto_submitted" if auto_submitted else "submitted"
        attempt["updatedAt"] = attempt["submittedAt"]
        return _clone(attempt)


def with_exam_summary(attempt: Dict[str, Any]) -> Dict[str, Any]:
    """Attach a populated-style exam summary (mirrors JS withExamSummary)."""
    exam = get_demo_exam_by_id(attempt["examId"])
    result = _clone(attempt)
    if exam:
        result["examId"] = {
            "id": exam["id"],
            "title": exam["title"],
            "subject": exam["subject"],
            "grade": exam["grade"],
            "duration": exam["duration"],
        }
    return result
