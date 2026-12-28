"""
ExamAI — In-memory demo exam store (replaces demoExamStore.js).
Thread-safe, used when MongoDB is unavailable. Serializes to camelCase.
"""
from __future__ import annotations

import copy
import threading
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional


_lock = threading.Lock()

_DEFAULT_PROCTOR_SETTINGS: Dict[str, Any] = {
    "faceDetection": True,
    "eyeTracking": True,
    "tabSwitchDetection": True,
    "audioMonitoring": True,
    "copyPasteBlocking": True,
    "autoDisqualifyOnFlags": 0,
    "allowedFaces": 1,
}

_DEMO_EXAMS: List[Dict[str, Any]] = []


def _iso(val: Any) -> Optional[str]:
    if val is None:
        return None
    if isinstance(val, datetime):
        return val.isoformat()
    return str(val)


def _normalize_question(q: Dict[str, Any]) -> Dict[str, Any]:
    qid = q.get("id") or str(uuid.uuid4())
    opts = []
    for o in q.get("options", []):
        opts.append({
            "id": o.get("id") or str(uuid.uuid4()),
            "text": o.get("text", ""),
            "isCorrect": bool(o.get("isCorrect", o.get("is_correct", False))),
        })
    return {
        "id": qid,
        "text": q.get("text", ""),
        "options": opts,
        "marks": int(q.get("marks", 4)),
        "difficulty": q.get("difficulty", "medium"),
        "explanation": q.get("explanation"),
    }


def _clone(exam: Dict[str, Any]) -> Dict[str, Any]:
    return copy.deepcopy(exam)


def get_demo_exam_collection() -> List[Dict[str, Any]]:
    with _lock:
        return [_clone(e) for e in _DEMO_EXAMS]


def get_demo_exam_by_id(exam_id: str) -> Optional[Dict[str, Any]]:
    with _lock:
        exam = next((e for e in _DEMO_EXAMS if e["id"] == exam_id), None)
        return _clone(exam) if exam else None


def create_demo_exam(payload: Dict[str, Any]) -> Dict[str, Any]:
    now = datetime.utcnow().isoformat()
    questions = [_normalize_question(q) for q in (payload.get("questions") or [])]
    total_marks = sum(q["marks"] for q in questions) or int(payload.get("totalMarks") or payload.get("total_marks") or 0)

    ps = payload.get("proctorSettings") or payload.get("proctor_settings") or dict(_DEFAULT_PROCTOR_SETTINGS)
    exam: Dict[str, Any] = {
        "id": str(uuid.uuid4()),
        "title": payload.get("title", "Untitled Demo Exam"),
        "subject": payload.get("subject", "General"),
        "grade": payload.get("grade", "Demo"),
        "description": payload.get("description"),
        "duration": int(payload.get("duration", 30)),
        "totalMarks": total_marks,
        "passingMarks": int(payload.get("passingMarks", payload.get("passing_marks", 0))),
        "scheduledAt": _iso(payload.get("scheduledAt") or payload.get("scheduled_at") or now),
        "endsAt": _iso(payload.get("endsAt") or payload.get("ends_at")),
        "status": payload.get("status", "draft"),
        "questions": questions,
        "allowedStudents": payload.get("allowedStudents") or payload.get("allowed_students") or [],
        "createdBy": payload.get("createdBy") or payload.get("created_by") or "admin-1",
        "proctorSettings": ps,
        "createdAt": now,
        "updatedAt": now,
    }
    with _lock:
        _DEMO_EXAMS.append(exam)
    return _clone(exam)


def update_demo_exam(exam_id: str, payload: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    with _lock:
        exam = next((e for e in _DEMO_EXAMS if e["id"] == exam_id), None)
        if not exam:
            return None
        key_map = {
            "passing_marks": "passingMarks",
            "scheduled_at": "scheduledAt",
            "ends_at": "endsAt",
            "allowed_students": "allowedStudents",
            "proctor_settings": "proctorSettings",
        }
        for k, v in payload.items():
            if k in ("id", "createdAt", "created_at") or v is None:
                continue
            target_k = key_map.get(k, k)
            if target_k == "questions":
                exam["questions"] = [_normalize_question(q) for q in v]
            elif target_k in ("scheduledAt", "endsAt"):
                exam[target_k] = _iso(v)
            else:
                exam[target_k] = v
        exam["updatedAt"] = datetime.utcnow().isoformat()
        exam["totalMarks"] = sum(q.get("marks", 4) for q in exam["questions"])
        return _clone(exam)


def publish_demo_exam(exam_id: str) -> Optional[Dict[str, Any]]:
    with _lock:
        exam = next((e for e in _DEMO_EXAMS if e["id"] == exam_id), None)
        if not exam:
            return None
        exam["status"] = "scheduled"
        exam["updatedAt"] = datetime.utcnow().isoformat()
        return _clone(exam)


def delete_demo_exam(exam_id: str) -> Optional[Dict[str, Any]]:
    with _lock:
        idx = next((i for i, e in enumerate(_DEMO_EXAMS) if e["id"] == exam_id), -1)
        if idx == -1:
            return None
        removed = _DEMO_EXAMS.pop(idx)
        return _clone(removed)


def add_demo_question(exam_id: str, question: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    with _lock:
        exam = next((e for e in _DEMO_EXAMS if e["id"] == exam_id), None)
        if not exam:
            return None
        new_q = _normalize_question(question)
        exam["questions"].append(new_q)
        exam["totalMarks"] = sum(q.get("marks", 4) for q in exam["questions"])
        exam["updatedAt"] = datetime.utcnow().isoformat()
        return _clone(exam)


def update_demo_question(
    exam_id: str, question_id: str, payload: Dict[str, Any]
) -> Optional[Dict[str, Any]]:
    with _lock:
        exam = next((e for e in _DEMO_EXAMS if e["id"] == exam_id), None)
        if not exam:
            return None
        question = next((q for q in exam["questions"] if q["id"] == question_id), None)
        if not question:
            return None
        normalized = _normalize_question({**question, **payload, "id": question_id})
        question.update(normalized)
        exam["totalMarks"] = sum(q.get("marks", 4) for q in exam["questions"])
        exam["updatedAt"] = datetime.utcnow().isoformat()
        return copy.deepcopy(question)


def delete_demo_question(exam_id: str, question_id: str) -> Optional[Dict[str, Any]]:
    with _lock:
        exam = next((e for e in _DEMO_EXAMS if e["id"] == exam_id), None)
        if not exam:
            return None
        exam["questions"] = [q for q in exam["questions"] if q["id"] != question_id]
        exam["totalMarks"] = sum(q.get("marks", 4) for q in exam["questions"])
        exam["updatedAt"] = datetime.utcnow().isoformat()
        return _clone(exam)


def get_demo_exam_stats() -> Dict[str, Any]:
    from app.utils.demo_attempt_store import count_active_demo_attempts

    with _lock:
        active = sum(1 for e in _DEMO_EXAMS if e["status"] == "live")
        return {
            "activeExams": active,
            "totalExams": len(_DEMO_EXAMS),
            "studentsOnline": count_active_demo_attempts(),
        }


def to_student_view(exam: Dict[str, Any]) -> Dict[str, Any]:
    c = _clone(exam)
    for q in c.get("questions", []):
        for opt in q.get("options", []):
            opt.pop("isCorrect", None)
            opt.pop("is_correct", None)
    return c
