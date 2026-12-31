"""Self-study exercises, kept apart from official assessments and proctoring."""
from datetime import UTC, datetime, timedelta
from random import Random
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from psycopg.types.json import Jsonb
from pydantic import Field

from app.database import connection
from app.middleware.auth import require_roles
from app.schemas import CamelModel

router = APIRouter(prefix="/practice", tags=["practice"])
_student = Depends(require_roles("student"))


def exercises(day):
    rng = Random(day.isoformat() if day else None)
    a, b, c = rng.randint(3, 12), rng.randint(4, 15), rng.randint(2, 9)
    base = rng.randint(2, 12) * 20
    percent = rng.choice([5, 10, 15, 20, 25, 30, 50])
    width, length = rng.randint(3, 12), rng.randint(5, 16)
    pool = [
        (f"What is {percent}% of {base}?", percent * base // 100,
         f"Multiply {base} by {percent} and divide by 100."),
        (f"Solve for x if {a}x + {c} = {a*b+c}.", b,
         f"Subtract {c} from both sides, then divide by {a}."),
        (f"What comes next in the sequence {b}, {b+c}, {b+2*c}, {b+3*c}?", b+4*c,
         f"Each term increases by {c}."),
        (f"A rectangle is {width} cm wide and {length} cm long. What is its perimeter in cm?",
         2*(width+length), "Add the width and length, then double the sum."),
        (f"Evaluate {a} + {b} × {c}.", a+b*c, "Multiply before adding."),
        (f"What is the mean of {a}, {a+b}, and {a+2*b}?", a+b, "Add all three numbers and divide by three."),
        (f"How many minutes are in {c} hours and {b} minutes?", c*60+b, "Each hour adds 60 minutes."),
    ]
    result = []
    for prompt, answer, explanation in rng.sample(pool, 3 if day else 5):
        choices = [answer, answer-1, answer+2, answer+rng.randint(3, 8)]
        rng.shuffle(choices)
        result.append(dict(prompt=prompt, choices=choices, correct=choices.index(answer), explanation=explanation))
    return result


async def present(conn, row):
    day = row["daily_date"]
    streak = 0
    if day:
        cursor = await conn.execute("""
            SELECT daily_date FROM practice_sessions
            WHERE student_id = %s AND answers IS NOT NULL AND daily_date <= %s
            ORDER BY daily_date DESC
        """, (row["student_id"], day))
        expected = day if row["answers"] is not None else day - timedelta(days=1)
        async for item in cursor:
            if item["daily_date"] != expected:
                break
            streak += 1
            expected -= timedelta(days=1)
    questions = row["questions"]
    answers = row["answers"]
    score = None
    if answers is None:
        questions = [dict(prompt=q["prompt"], choices=q["choices"]) for q in questions]
    else:
        score = sum(q["correct"] == answer for q, answer in zip(questions, answers))
    return {"success": True, "data": dict(id=row["id"], date=day, streak=streak,
                                          questions=questions, answers=answers, score=score)}


@router.post("/start/{mode}")
async def start(mode: Literal["daily", "practice"], user: dict = _student):
    day = datetime.now(UTC).date() if mode == "daily" else None
    async with connection() as conn:
        cursor = await conn.execute("""
            INSERT INTO practice_sessions (id, student_id, daily_date, questions)
            VALUES (%s, %s, %s, %s) ON CONFLICT (student_id, daily_date) DO NOTHING RETURNING *
        """, (uuid4().hex, user["id"], day, Jsonb(exercises(day))))
        row = await cursor.fetchone()
        if not row:
            cursor = await conn.execute(
                "SELECT * FROM practice_sessions WHERE student_id = %s AND daily_date = %s",
                (user["id"], day))
            row = await cursor.fetchone()
        return await present(conn, row)


class Submission(CamelModel):
    answers: list[Literal[0, 1, 2, 3]] = Field(min_length=3, max_length=5)


@router.post("/{session_id}/submit")
async def submit(session_id: str, body: Submission, user: dict = _student):
    async with connection() as conn:
        cursor = await conn.execute(
            "SELECT * FROM practice_sessions WHERE id = %s AND student_id = %s FOR UPDATE",
            (session_id, user["id"]))
        row = await cursor.fetchone()
        if not row:
            raise HTTPException(404, "Practice session not found")
        if row["answers"] is None:
            if row["daily_date"] and row["daily_date"] != datetime.now(UTC).date():
                raise HTTPException(409, "A new daily challenge is ready. Reopen it from your dashboard.")
            if len(body.answers) != len(row["questions"]):
                raise HTTPException(422, "Answer every question")
            await conn.execute("UPDATE practice_sessions SET answers = %s WHERE id = %s",
                               (Jsonb(body.answers), session_id))
            row["answers"] = body.answers
        return await present(conn, row)
