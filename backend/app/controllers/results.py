"""
ExamAI — Results controller (replaces resultController.js).
getExamResults, getStudentResult, getClassStats
"""

from __future__ import annotations

from typing import Dict, List

from fastapi import HTTPException

from app.models.attempt import Attempt
from app.models.exam import Exam
from app.models.user import User


def _build_question_results(attempt_dict: dict, exam_dict: dict) -> List[dict]:
    results = []
    answers = attempt_dict.get("answers", [])
    for q in exam_dict.get("questions", []):
        qid = str(q.get("id"))
        answer = next((a for a in answers if str(a.get("questionId")) == qid), None)
        options = q.get("options", [])
        correct = next((o for o in options if o.get("isCorrect")), None)
        chosen = None
        if answer and answer.get("selectedOptionId"):
            chosen = next(
                (
                    o
                    for o in options
                    if str(o.get("id")) == str(answer["selectedOptionId"])
                ),
                None,
            )
        is_correct = bool(
            chosen and correct and str(chosen.get("id")) == str(correct.get("id"))
        )
        marks = q.get("marks", 4)
        results.append(
            {
                "question": {
                    "id": qid,
                    "text": q.get("text", ""),
                    "marks": marks,
                    "difficulty": q.get("difficulty", "medium"),
                    "explanation": q.get("explanation"),
                },
                "options": [
                    {"id": str(o.get("id")), "text": o.get("text", "")} for o in options
                ],
                "selectedOption": {"id": str(chosen["id"]), "text": chosen["text"]}
                if chosen
                else None,
                "correctOption": {"id": str(correct["id"]), "text": correct["text"]}
                if correct
                else None,
                "isCorrect": is_correct,
                "marksAwarded": marks if is_correct else 0,
            }
        )
    return results


def _build_question_analysis(
    attempts: List[dict], exam_dict: dict | None
) -> List[dict]:
    if not exam_dict:
        return []
    analysis = []
    for q in exam_dict.get("questions", []):
        qid = str(q.get("id"))
        correct_opt = next(
            (o for o in q.get("options", []) if o.get("isCorrect")), None
        )
        correct_id = str(correct_opt["id"]) if correct_opt else None
        correct_count = 0
        incorrect_count = 0
        skipped_count = 0
        for a in attempts:
            ans = next(
                (x for x in a.get("answers", []) if str(x.get("questionId")) == qid),
                None,
            )
            sel = ans.get("selectedOptionId") if ans else None
            if not sel:
                skipped_count += 1
            elif correct_id and str(sel) == correct_id:
                correct_count += 1
            else:
                incorrect_count += 1
        total = max(1, len(attempts))
        analysis.append(
            {
                "questionId": qid,
                "questionText": q.get("text", ""),
                "correctCount": correct_count,
                "incorrectCount": incorrect_count,
                "skippedCount": skipped_count,
                "accuracy": round((correct_count / total) * 100),
                "difficulty": q.get("difficulty", "medium"),
            }
        )
    return analysis


async def get_exam_results(exam_id: str) -> dict:
    attempts_db = await Attempt.rows(
        "exam_id = %s AND status IN ('submitted','auto_submitted','disqualified')",
        (exam_id,),
        suffix="ORDER BY score DESC NULLS LAST, id",
    )

    user_cache: Dict[str, dict] = {}
    ranked = []
    for i, a in enumerate(attempts_db):
        d = a.to_dict()
        sid = d["studentId"]
        if sid not in user_cache:
            try:
                u = await User.get(sid)
                if u:
                    user_cache[sid] = {
                        "id": str(u.id),
                        "name": u.name,
                        "email": u.email,
                        "rollNumber": u.roll_number,
                    }
            except Exception:
                pass
        ranked.append({**d, "student": user_cache.get(sid), "rank": i + 1})
    return {"success": True, "data": ranked}


async def get_student_result(attempt_id: str, current_user: dict) -> dict:
    attempt_db = await Attempt.get(attempt_id)
    if not attempt_db:
        raise HTTPException(status_code=404, detail="Result not found")
    if (
        current_user["role"] == "student"
        and str(attempt_db.student_id) != current_user["id"]
    ):
        raise HTTPException(status_code=403, detail="Access denied")
    if attempt_db.status.value not in ("submitted", "auto_submitted", "disqualified"):
        raise HTTPException(
            status_code=409,
            detail="Results are unavailable until the attempt is submitted",
        )

    attempt_dict = attempt_db.to_dict()
    exam_db = await Exam.get(str(attempt_db.exam_id))

    exam_dict = exam_db.to_dict() if exam_db else None
    question_results = (
        _build_question_results(attempt_dict, exam_dict) if exam_dict else []
    )
    exam_meta = exam_db.to_student_view() if exam_db else None

    return {
        "success": True,
        "data": {
            "attempt": attempt_dict,
            "exam": exam_meta,
            "questionResults": question_results,
        },
    }


async def get_class_stats(exam_id: str) -> dict:
    attempts_db = await Attempt.rows(
        "exam_id = %s AND status IN ('submitted','auto_submitted','disqualified')",
        (exam_id,),
    )
    if not attempts_db:
        return {"success": True, "data": None}
    exam_db = await Exam.get(exam_id)
    return _build_stats(
        [a.to_dict() for a in attempts_db], exam_db.to_dict() if exam_db else None
    )


def _build_stats(attempts: List[dict], exam_dict: dict | None) -> dict:
    n = len(attempts)
    scores = [a.get("percentage") or 0 for a in attempts]
    passed = sum(1 for a in attempts if a.get("passed"))
    flagged_count = sum(1 for a in attempts if a.get("flags"))
    distribution = [
        {"range": "0–40%", "label": "Fail", "count": sum(1 for s in scores if s <= 40)},
        {
            "range": "41–59%",
            "label": "D",
            "count": sum(1 for s in scores if 40 < s <= 59),
        },
        {
            "range": "60–69%",
            "label": "C",
            "count": sum(1 for s in scores if 60 <= s <= 69),
        },
        {
            "range": "70–79%",
            "label": "B",
            "count": sum(1 for s in scores if 70 <= s <= 79),
        },
        {
            "range": "80–89%",
            "label": "A",
            "count": sum(1 for s in scores if 80 <= s <= 89),
        },
        {"range": "90–100%", "label": "A+", "count": sum(1 for s in scores if s >= 90)},
    ]
    for d in distribution:
        d["percentage"] = round((d["count"] / n) * 100)

    return {
        "success": True,
        "data": {
            "totalStudents": n,
            "attempted": n,
            "passed": passed,
            "failed": n - passed,
            "avgScore": round(sum(a.get("score") or 0 for a in attempts) / n, 1),
            "avgPercentage": round(sum(scores) / n),
            "highestScore": max(scores),
            "lowestScore": min(scores),
            "passRate": round((passed / n) * 100),
            "flaggedStudents": flagged_count,
            "distribution": distribution,
            "questionAnalysis": _build_question_analysis(attempts, exam_dict),
        },
    }
