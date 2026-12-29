"""Integration tests for the ExamAI FastAPI backend (isolated PostgreSQL schema)."""

from __future__ import annotations

import os
import sys
import unittest
from pathlib import Path

# Ensure backend/ is on sys.path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from uuid import uuid4

import psycopg
from dotenv import dotenv_values
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.conninfo import make_conninfo


class TestExamAIFastAPI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from unittest.mock import patch

        env = dotenv_values(Path(__file__).resolve().parents[2] / ".env")
        dsn = os.environ.get("TEST_DATABASE_URL") or env.get("TEST_DATABASE_URL")
        if not dsn:
            raise RuntimeError(
                "Set TEST_DATABASE_URL to a dedicated PostgreSQL test database"
            )
        schema = "exam_test_" + uuid4().hex
        connection = psycopg.connect(dsn, autocommit=True)
        cls.addClassCleanup(connection.close)
        connection.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
        cls.addClassCleanup(
            connection.execute,
            sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(schema)),
        )
        cls.test_dsn = make_conninfo(dsn, options=f"-c search_path={schema}")
        environment = patch.dict(
            os.environ,
            {
                "DATABASE_URL": make_conninfo(dsn, options=f"-c search_path={schema}"),
                "JWT_SECRET": uuid4().hex,
                "JWT_REFRESH_SECRET": uuid4().hex,
                "BOOTSTRAP_ADMIN_NAME": "Test Admin",
                "BOOTSTRAP_ADMIN_EMAIL": "admin@examai.in",
                "BOOTSTRAP_ADMIN_PASSWORD": "Admin@123",
            },
        )
        environment.start()
        cls.addClassCleanup(environment.stop)
        from app.config import get_settings

        get_settings.cache_clear()
        import main

        cls.client = cls.enterClassContext(TestClient(main.socket_app))
        response = cls.client.post(
            "/api/auth/register",
            json={
                "name": "Test Student",
                "email": "gurdeep@examai.in",
                "password": "Student@123",
            },
        )
        assert response.status_code == 201, response.text

    def _login(self, email: str, password: str, role: str) -> dict:
        resp = self.client.post(
            "/api/auth/login",
            json={"email": email, "password": password, "role": role},
        )
        self.assertEqual(resp.status_code, 200, resp.text)
        body = resp.json()
        self.assertTrue(body["success"])
        return body["data"]

    def test_health_and_camel_case_error_shape(self) -> None:
        res = self.client.get("/api/health")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["status"], "ok")

        bad = self.client.post(
            "/api/auth/login",
            json={
                "email": "admin@examai.in",
                "password": "wrongpassword",
                "role": "admin",
            },
        )
        self.assertEqual(bad.status_code, 401)
        err_json = bad.json()
        self.assertFalse(err_json["success"])
        self.assertEqual(err_json["code"], "INVALID_CREDENTIALS")
        self.assertIn("message", err_json)

    def test_admin_create_publish_and_student_attempt_flow(self) -> None:
        admin_auth = self._login("admin@examai.in", "Admin@123", "admin")
        admin_hdr = {"Authorization": f"Bearer {admin_auth['token']}"}

        # Create exam using camelCase payload matching frontend Exams.tsx
        create_res = self.client.post(
            "/api/exams",
            headers=admin_hdr,
            json={
                "title": "Biology Unit Test",
                "subject": "Biology",
                "grade": "Grade 12",
                "duration": 30,
                "scheduledAt": "2026-06-10T10:00:00Z",
                "passingMarks": 40,
                "questions": [
                    {
                        "text": "What is the powerhouse of the cell?",
                        "marks": 5,
                        "difficulty": "easy",
                        "options": [
                            {"text": "Nucleus", "isCorrect": False},
                            {"text": "Mitochondria", "isCorrect": True},
                            {"text": "Ribosome", "isCorrect": False},
                            {"text": "Golgi", "isCorrect": False},
                        ],
                    }
                ],
            },
        )
        self.assertEqual(create_res.status_code, 201, create_res.text)
        exam = create_res.json()["data"]
        self.assertEqual(exam["totalMarks"], 5)
        self.assertIn("scheduledAt", exam)

        # Publish exam
        pub_res = self.client.patch(
            f"/api/exams/{exam['id']}/publish", headers=admin_hdr
        )
        self.assertEqual(pub_res.status_code, 200)
        self.assertEqual(pub_res.json()["data"]["status"], "scheduled")

        # Transition scheduled -> live via status endpoint
        live_res = self.client.patch(
            f"/api/exams/{exam['id']}/status",
            headers=admin_hdr,
            json={"status": "live"},
        )
        self.assertEqual(live_res.status_code, 200)
        self.assertEqual(live_res.json()["data"]["status"], "live")

        # Student logs in and fetches student view (answers stripped)
        student_auth = self._login("gurdeep@examai.in", "Student@123", "student")
        student_hdr = {"Authorization": f"Bearer {student_auth['token']}"}

        view_res = self.client.get(
            f"/api/exams/{exam['id']}/student", headers=student_hdr
        )
        self.assertEqual(view_res.status_code, 200)
        student_exam = view_res.json()["data"]
        for opt in student_exam["questions"][0]["options"]:
            self.assertNotIn("isCorrect", opt)
            self.assertNotIn("is_correct", opt)

        # Start attempt
        start_res = self.client.post(
            "/api/attempts",
            headers=student_hdr,
            json={"examId": exam["id"]},
        )
        self.assertEqual(start_res.status_code, 201, start_res.text)
        attempt = start_res.json()["data"]
        self.assertEqual(attempt["examId"], exam["id"])

        # Save answer
        q = student_exam["questions"][0]
        correct_opt_id = exam["questions"][0]["options"][1]["id"]
        save_res = self.client.patch(
            f"/api/attempts/{attempt['id']}/answer",
            headers=student_hdr,
            json={"questionId": q["id"], "selectedOptionId": correct_opt_id},
        )
        self.assertEqual(save_res.status_code, 200)

        # A repeated start must resume the same attempt. A change for another
        # question must never be accepted into this attempt.
        resumed = self.client.post(
            "/api/attempts", headers=student_hdr, json={"examId": exam["id"]}
        )
        self.assertEqual(resumed.json()["data"]["id"], attempt["id"])
        invalid = self.client.patch(
            f"/api/attempts/{attempt['id']}/answer",
            headers=student_hdr,
            json={"questionId": "missing", "selectedOptionId": correct_opt_id},
        )
        self.assertEqual(invalid.status_code, 422)
        working = self.client.get(
            f"/api/results/attempt/{attempt['id']}", headers=student_hdr
        )
        self.assertEqual(working.status_code, 409)

        # Submit attempt
        sub_res = self.client.post(
            f"/api/attempts/{attempt['id']}/submit", headers=student_hdr
        )
        self.assertEqual(sub_res.status_code, 200)
        graded = sub_res.json()["data"]
        self.assertEqual(graded["score"], 5.0)
        self.assertEqual(graded["percentage"], 100.0)
        self.assertTrue(graded["passed"])

        repeated = self.client.post(
            f"/api/attempts/{attempt['id']}/submit", headers=student_hdr
        )
        self.assertEqual(repeated.json()["data"]["submittedAt"], graded["submittedAt"])

        # Fetch student result breakdown
        res_detail = self.client.get(
            f"/api/results/attempt/{attempt['id']}", headers=student_hdr
        )
        self.assertEqual(res_detail.status_code, 200)
        detail = res_detail.json()["data"]
        self.assertEqual(len(detail["questionResults"]), 1)
        self.assertTrue(detail["questionResults"][0]["isCorrect"])
        self.assertEqual(detail["questionResults"][0]["marksAwarded"], 5)

        # Admin stats and settings
        stats_res = self.client.get(
            f"/api/results/exam/{exam['id']}/stats", headers=admin_hdr
        )
        self.assertEqual(stats_res.status_code, 200)
        self.assertEqual(stats_res.json()["data"]["passRate"], 100)

        settings_res = self.client.put(
            "/api/settings",
            headers=admin_hdr,
            json={"institutionName": "ExamAI Test Academy", "defaultPassingMarks": 50},
        )
        self.assertEqual(settings_res.status_code, 200)
        self.assertEqual(
            settings_res.json()["data"]["institutionName"], "ExamAI Test Academy"
        )

    def test_parallel_answers_flag_and_offline_expiry(self):
        from concurrent.futures import ThreadPoolExecutor
        from app.deadlines import process_deadlines
        from app.socket_manager import _persist_flag

        admin = self._login("admin@examai.in", "Admin@123", "admin")
        student = self._login("gurdeep@examai.in", "Student@123", "student")
        admin_headers = {"Authorization": f"Bearer {admin['token']}"}
        headers = {"Authorization": f"Bearer {student['token']}"}
        options = [{"text": str(i), "isCorrect": i == 1} for i in range(4)]
        response = self.client.post(
            "/api/exams",
            headers=admin_headers,
            json={
                "title": "Concurrent saves",
                "subject": "Math",
                "grade": "12",
                "duration": 5,
                "passingMarks": 50,
                "scheduledAt": "2020-01-01T00:00:00Z",
                "questions": [
                    {"text": f"Question {i}", "options": options} for i in range(4)
                ],
            },
        )
        self.assertEqual(response.status_code, 201, response.text)
        exam = response.json()["data"]
        self.client.patch(
            f"/api/exams/{exam['id']}/publish", headers=admin_headers
        ).raise_for_status()

        def start():
            result = self.client.post(
                "/api/attempts", headers=headers, json={"examId": exam["id"]}
            )
            result.raise_for_status()
            return result.json()["data"]["id"]

        with ThreadPoolExecutor(max_workers=5) as executor:
            starts = [executor.submit(start) for _ in range(2)]
            attempt_id, resumed_id = [future.result() for future in starts]
            self.assertEqual(attempt_id, resumed_id)
            futures = [
                executor.submit(
                    self.client.patch,
                    f"/api/attempts/{attempt_id}/answer",
                    headers=headers,
                    json={
                        "questionId": q["id"],
                        "selectedOptionId": q["options"][1]["id"],
                    },
                )
                for q in exam["questions"]
            ]
            self.client.portal.call(
                _persist_flag,
                exam["id"],
                attempt_id,
                student["user"]["id"],
                {"type": "tab_switch"},
            )
            for future in futures:
                future.result().raise_for_status()

        with psycopg.connect(self.test_dsn) as conn:
            conn.execute(
                "UPDATE attempts SET started_at = now() - interval '6 minutes' WHERE id = %s",
                (attempt_id,),
            )
        self.client.portal.call(process_deadlines)
        attempt = self.client.get(
            f"/api/attempts/{attempt_id}", headers=headers
        ).json()["data"]
        self.assertEqual(attempt["status"], "auto_submitted")
        self.assertEqual(attempt["percentage"], 100)
        self.assertEqual(len(attempt["answers"]), 4)
        self.assertEqual(len(attempt["flags"]), 1)

    def test_logout_invalidates_access_and_refresh(self):
        session = self._login("gurdeep@examai.in", "Student@123", "student")
        headers = {"Authorization": f"Bearer {session['token']}"}
        self.client.post("/api/auth/logout", headers=headers).raise_for_status()
        denied = self.client.get("/api/auth/me", headers=headers)
        self.assertEqual(denied.status_code, 401)
        self.assertEqual(denied.headers["cache-control"], "no-store")
        self.assertEqual(
            self.client.post(
                "/api/auth/refresh", json={"refreshToken": session["refreshToken"]}
            ).status_code,
            401,
        )

    def test_invalid_answer_key_cannot_be_published(self):
        admin = self._login("admin@examai.in", "Admin@123", "admin")
        headers = {"Authorization": f"Bearer {admin['token']}"}
        draft = self.client.post(
            "/api/exams",
            headers=headers,
            json={
                "title": "Incomplete draft",
                "subject": "Physics",
                "grade": "12",
                "duration": 30,
                "passingMarks": 50,
                "scheduledAt": "2030-01-01T00:00:00Z",
                "questions": [
                    {
                        "text": "Select one",
                        "options": [{"text": str(i)} for i in range(4)],
                    }
                ],
            },
        )
        draft.raise_for_status()
        url = "/api/exams/" + draft.json()["data"]["id"]
        for response in (
            self.client.patch(url + "/publish", headers=headers),
            self.client.put(url, json={"status": "live"}, headers=headers),
        ):
            self.assertEqual(response.status_code, 400)
        self.assertEqual(
            self.client.get(url, headers=headers).json()["data"]["status"], "draft"
        )


if __name__ == "__main__":
    unittest.main()
