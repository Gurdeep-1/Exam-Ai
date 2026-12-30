"""Advance schedules and grade expired attempts even when the browser disconnects."""

import asyncio
from datetime import UTC, datetime

from app.database import connection, transactional
from app.logger import logger
from app.notifications import enqueue
from app.models.attempt import Attempt
from app.models.exam import Exam
from app.socket_manager import notify_completion


@transactional
async def process_deadlines():
    completed = []
    async with connection() as conn:
        await conn.execute("""
            UPDATE exams SET status = 'live'
            WHERE status = 'scheduled' AND scheduled_at <= now()
        """)
        await conn.execute("""
            UPDATE exams SET status = 'ended'
            WHERE status IN ('scheduled', 'live') AND ends_at <= now()
        """)
        cursor = await conn.execute("""
            SELECT a.* FROM attempts a JOIN exams e ON e.id = a.exam_id
            WHERE a.status = 'in_progress'
              AND least(a.started_at + e.duration * interval '1 minute', e.ends_at) <= now()
            ORDER BY a.started_at LIMIT 100 FOR UPDATE OF a SKIP LOCKED
        """)
        for row in await cursor.fetchall():
            attempt = Attempt.model_validate(row)
            exam = await Exam.get(attempt.exam_id)
            attempt.compute_grade(exam, auto_submitted=True)
            attempt.updated_at = datetime.now(UTC)
            await attempt.save()
            await enqueue(attempt)
            completed.append(attempt)
    return completed


async def monitor_deadlines():
    while True:
        try:
            for attempt in await process_deadlines():
                await notify_completion(attempt)
        except Exception:
            logger.exception("Could not process exam deadlines")
        await asyncio.sleep(5)
