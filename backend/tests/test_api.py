"""Integration tests for the ExamAI FastAPI backend (demo mode)."""
from __future__ import annotations

import os
import sys
import unittest
from pathlib import Path

# Ensure backend/ is on sys.path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402
import main as app_main  # noqa: E402


class TestExamAIFastAPI(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app_main.app)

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
            json={"email": "admin@examai.in", "password": "wrongpassword", "role": "admin"},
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
        pub_res = self.client.patch(f"/api/exams/{exam['id']}/publish", headers=admin_hdr)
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

        view_res = self.client.get(f"/api/exams/{exam['id']}/student", headers=student_hdr)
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

        # Submit attempt
        sub_res = self.client.post(f"/api/attempts/{attempt['id']}/submit", headers=student_hdr)
        self.assertEqual(sub_res.status_code, 200)
        graded = sub_res.json()["data"]
        self.assertEqual(graded["score"], 5.0)
        self.assertEqual(graded["percentage"], 100.0)
        self.assertTrue(graded["passed"])

        # Fetch student result breakdown
        res_detail = self.client.get(f"/api/results/attempt/{attempt['id']}", headers=student_hdr)
        self.assertEqual(res_detail.status_code, 200)
        detail = res_detail.json()["data"]
        self.assertEqual(len(detail["questionResults"]), 1)
        self.assertTrue(detail["questionResults"][0]["isCorrect"])
        self.assertEqual(detail["questionResults"][0]["marksAwarded"], 5)

        # Admin stats and settings
        stats_res = self.client.get(f"/api/results/exam/{exam['id']}/stats", headers=admin_hdr)
        self.assertEqual(stats_res.status_code, 200)
        self.assertEqual(stats_res.json()["data"]["passRate"], 100)

        settings_res = self.client.put(
            "/api/settings",
            headers=admin_hdr,
            json={"institutionName": "ExamAI Test Academy", "defaultPassingMarks": 50},
        )
        self.assertEqual(settings_res.status_code, 200)
        self.assertEqual(settings_res.json()["data"]["institutionName"], "ExamAI Test Academy")


if __name__ == "__main__":
    unittest.main()
