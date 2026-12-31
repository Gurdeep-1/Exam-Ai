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
                "RATE_LIMIT_AUTH_MAX": "100",
                "BREVO_API_KEY": "", "SMTP_HOST": "",
                "SMS_WEBHOOK_URL": "",
                "OLLAMA_MODEL": "",
                "PREVIEW_CLIENT_URLS": "https://preview.example.org,https://next.example.org",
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
        admin = cls.client.post("/api/auth/login", json={
            "email": "admin@examai.in", "password": "Admin@123", "role": "admin",
        }).raise_for_status().json()["data"]
        cls.staff_headers = {"Authorization": "Bearer " + admin["token"]}
        response = cls.client.post(
            "/api/auth/register", headers=cls.staff_headers,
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

    def test_academic_tools(self):
        from io import BytesIO
        from openpyxl import Workbook
        admin = self.staff_headers
        student = self._login("gurdeep@examai.in", "Student@123", "student")
        headers = {"Authorization": "Bearer " + student["token"]}
        root = "/api/academics"
        book = Workbook()
        book.active.append(["name", "email", "password", "department", "semester", "className", "rollNumber"])
        book.active.append(["Import Test", "import@example.org", "TestPass123", "Science", 2, "A", "001"])
        file = BytesIO()
        book.save(file)
        files = {"file": ("students.xlsx", file.getvalue())}
        preview = self.client.post(root + "/students", headers=admin, files=files).raise_for_status().json()["data"]
        self.assertEqual(preview[0]["className"], "A")
        self.assertNotIn("password", preview[0])
        commit = root + "/students?preview=false"
        self.assertEqual(self.client.post(commit, headers=admin, files=files).status_code, 200)
        self.assertEqual(self.client.post(commit, headers=admin, files=files).status_code, 409)
        bad = b"name,email,password\nValid User,valid@example.org,Pass12345\nBad User,broken,x"
        self.assertEqual(self.client.post(commit, headers=admin, files={"file": ("bad.csv", bad)}).status_code, 422)
        spaced = b"name,email,password\nValid User,valid@example.org, Pass12345"
        self.assertEqual(self.client.post(commit, headers=admin, files={"file": ("bad.csv", spaced)}).status_code, 422)
        roster = self.client.get("/api/users/roster", headers=admin).json()["data"]
        self.assertFalse(any(row["contact"] == "valid@example.org" for row in roster))
        imported = next(row for row in roster if row["contact"] == "import@example.org")
        self.assertEqual(imported["rollNumber"], "001")
        self.assertEqual(imported["semester"], "2")
        question = {"text": "Which is largest?", "difficulty": "hard", "explanation": "Four is largest.",
                    "options": [{"text": str(i), "isCorrect": i == 4} for i in range(1, 5)]}
        self.client.post(root + "/questions", headers=admin, json={**question, "subject": "Arithmetic"}).raise_for_status()
        bank = self.client.get(root + "/questions?difficulty=hard&search=Arithmetic", headers=admin).json()["data"]
        self.assertEqual(bank[0]["question"]["text"], question["text"])
        self.assertEqual(self.client.get(root + "/questions", headers=headers).status_code, 403)
        exam = self.client.post("/api/exams", headers=admin, json={
            "title": "Shuffle test", "subject": "Math", "grade": "7", "duration": 10, "passingMarks": 50,
            "scheduledAt": "2020-01-01T00:00:00Z", "shuffleQuestions": True, "shuffleOptions": True,
            "allowedStudents": [student["user"]["id"], imported["id"]], "questions": [question] * 5,
        }).raise_for_status().json()["data"]
        eid = exam["id"]
        self.client.patch(f"/api/exams/{eid}/publish", headers=admin).raise_for_status()
        def view():
            return self.client.get(f"/api/exams/{eid}/student", headers=headers).json()["data"]["questions"]
        questions = view()
        self.assertEqual(questions, view())
        self.assertNotIn("isCorrect", str(questions))
        self.assertNotIn("explanation", str(questions))
        start = self.client.post("/api/attempts", headers=headers, json={"examId": eid}).json()["data"]
        path = "/api/attempts/" + start["id"]
        for q in questions:
            choice = next(o for o in q["options"] if o["text"] == "4")
            self.client.patch(path + "/answer", headers=headers,
                              json={"questionId": q["id"], "selectedOptionId": choice["id"]}).raise_for_status()
        result = self.client.post(path + "/submit", headers=headers).json()["data"]
        self.assertEqual(result["percentage"], 100)
        attendance = self.client.get(root + "/attendance/" + eid, headers=admin).json()["data"]
        self.assertCountEqual([a["status"] for a in attendance], ["not_started", "submitted"])

    def test_study_without_a_model(self):
        from pydantic import ValidationError
        from app.routers.study import QuizItem

        admin = self.staff_headers
        status = self.client.get("/api/study/status", headers=admin).raise_for_status().json()
        self.assertFalse(status["data"]["configured"])
        upload = {"file": ("notes.pdf", b"Invalid PDF")}
        self.assertEqual(self.client.post("/api/study/questions", headers=admin, files=upload).status_code, 422)
        with self.assertRaises(ValidationError):
            QuizItem(prompt="Choose one", choices=["A", "a ", "B", "C"], correct=0, explanation="Answer A")

    def test_client_url_matches_browser_origin(self):
        from app.config import Settings
        for value, expected in [
            ("  https://ExamAI.Example.Org:443/ ", "https://examai.example.org"),
            ("http://localhost:3000/", "http://localhost:3000"),
            ("http://[::1]:5001/", "http://[::1]:5001"),
        ]:
            self.assertEqual(Settings(_env_file=None, client_url=value).client_url, expected)
        for invalid in ["https://example.org:bad", "https://example.org/login",
                        "https://user@example.org", "https://example.org?query"]:
            with self.assertRaises(ValueError):
                Settings(_env_file=None, client_url=invalid)

    def test_preview_origins_are_optional_and_exact(self):
        from app.config import Settings
        primary = "https://exam.example.org"
        def origins(value):
            return Settings(_env_file=None, client_url=primary, preview_client_urls=value).client_origins
        self.assertEqual(origins(""), [primary])
        self.assertEqual(origins(f"https://ONE.example.org:443/, {primary}, https://two.example.org, https://one.example.org"),
                         [primary, "https://one.example.org", "https://two.example.org"])
        for invalid in ["https://*.example.org", "*", "http://example.org", "https://example.org/login"]:
            with self.assertRaises(ValueError):
                origins(invalid)
        for origin in ["https://preview.example.org", "https://next.example.org", "https://other.example.org"]:
            response = self.client.options("/api/auth/login", headers={
                "Origin": origin, "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "authorization,content-type",
            })
            if origin == "https://other.example.org":
                self.assertNotIn("access-control-allow-origin", response.headers)
            else:
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.headers["access-control-allow-origin"], origin)

    def test_shared_network_login_limits(self):
        from unittest.mock import patch
        from app.config import get_settings
        from app.middleware.login_limits import LoginLimits

        settings = get_settings().model_copy(update={
            "rate_limit_auth_max": 1,
            "rate_limit_student_ip_max": 4,
        })
        password = uuid4().hex
        first = {"email": "school1@example.org", "password": password, "role": "student"}
        second = {**first, "email": "school2@example.org"}
        for i, student in enumerate((first, second)):
            self.client.post("/api/auth/register", headers=self.staff_headers, json={
                **student, "name": f"Class member {i}", "rollNumber": f"CLASS-{i}",
            }).raise_for_status()

        with patch("app.controllers.auth.login_limits", LoginLimits(settings)):
            self.client.post("/api/auth/login", json=first).raise_for_status()
            limited = self.client.post("/api/auth/login", json={**first, "email": "CLASS-0"})
            self.assertEqual(limited.status_code, 429)
            self.assertEqual(limited.json()["code"], "RATE_LIMITED")
            self.assertGreater(int(limited.headers["retry-after"]), 0)
            self.client.post("/api/auth/login", json=second).raise_for_status()
            self._login("admin@examai.in", "Admin@123", "admin")

    def test_login_network_budgets(self):
        from fastapi import HTTPException
        from app.config import get_settings
        from app.middleware.login_limits import LoginLimits

        quotas = LoginLimits(get_settings().model_copy(update={
            "rate_limit_student_failures_per_minute": 1, "rate_limit_student_ip_max": 2,
        }))
        quotas.record_failure("school")
        with self.assertRaises(HTTPException) as blocked:
            quotas.check_network("school", student=True)
        self.assertEqual(blocked.exception.status_code, 429)
        quotas.check_network("school", student=False)
        for _ in range(2):
            quotas.check_network("other", student=True)
        with self.assertRaises(HTTPException) as blocked:
            quotas.check_network("other", student=True)
        self.assertEqual(blocked.exception.status_code, 429)

    def test_health_and_camel_case_error_shape(self) -> None:
        res = self.client.get("/api/health")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.headers.get('Permissions-Policy'), 'display-capture=()')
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

    def test_selected_students_exam(self):
        headers = self.staff_headers
        registered = self.client.post("/api/auth/register", headers=headers, json={
            "name": "Roster Student", "email": "roster@example.org", "password": "Roster123",
        }).raise_for_status().json()["data"]["user"]
        uid = registered["id"]
        students = self.client.get("/api/users/roster", headers=headers).raise_for_status().json()["data"]
        self.assertIn(uid, [s["id"] for s in students])
        exam = {"title": "Restricted Exam", "subject": "Science", "grade": "12",
                "scheduledAt": "2020-01-01T00:00:00Z", "duration": 15, "passingMarks": 50,
                "questions": [{"text": "Which is first?", "options": [
                    {"text": x, "isCorrect": x == "A"} for x in "ABCD"]}]}
        for invalid in (["missing"], [uid, uid]):
            self.assertEqual(self.client.post("/api/exams", headers=headers,
                             json=dict(exam, allowedStudents=invalid)).status_code, 400)
        eid = self.client.post("/api/exams", headers=headers, json=dict(
            exam, allowedStudents=[uid])).raise_for_status().json()["data"]["id"]
        url = "/api/exams/" + eid
        self.client.patch(url + "/publish", headers=headers).raise_for_status()
        for email, pwd, allowed in [("roster@example.org", "Roster123", True),
                                    ("gurdeep@examai.in", "Student@123", False)]:
            student = {"Authorization": "Bearer " + self._login(email, pwd, "student")["token"]}
            self.assertEqual(self.client.get("/api/users/roster", headers=student).status_code, 403)
            rows = self.client.get("/api/exams?limit=100", headers=student).json()["data"]["data"]
            self.assertEqual(eid in [r["id"] for r in rows], allowed)
            view = self.client.get(url + "/student", headers=student)
            self.assertEqual(view.status_code, 200 if allowed else 403)
            if allowed:
                self.assertNotIn("allowedStudents", view.json()["data"])
            start = self.client.post("/api/attempts", headers=student, json={"examId": eid})
            self.assertEqual(start.status_code, 201 if allowed else 403)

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

        branding = self.client.get("/api/settings/branding", headers=student_hdr)
        self.assertEqual(branding.json()["data"], {
            "institutionName": "ExamAI Test Academy", "institutionLogo": "",
        })
        invalid = self.client.put("/api/settings", headers=admin_hdr,
                                  json={"institutionLogo": "https://example.org/logo.png"})
        self.assertEqual(invalid.status_code, 422)
        history = self.client.get("/api/attempts/me", headers=student_hdr).json()["data"]
        entry = next(a for a in history if a["id"] == attempt["id"])
        self.assertEqual(entry["examId"]["subject"], exam["subject"])
        self.assertNotIn("questions", entry["examId"])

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
            answer_url = f"/api/attempts/{attempt_id}/answer"
            first, second = exam["questions"][:2]
            mismatch = self.client.patch(
                answer_url,
                headers=headers,
                json={"questionId": first["id"], "selectedOptionId": second["options"][0]["id"]},
            )
            self.assertEqual(mismatch.status_code, 422)
            self.client.patch(
                answer_url, headers=headers,
                json={"questionId": first["id"], "selectedOptionId": None},
            ).raise_for_status()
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

    def test_user_management_proctor_and_results(self):
        admin = self._login("admin@examai.in", "Admin@123", "admin")
        headers = {"Authorization": f"Bearer {admin['token']}"}
        student = self.client.post("/api/auth/register", headers=self.staff_headers, json={
            "name": "Proctor Student", "email": "proctor@example.org", "password": "Student@123",
        }).json()["data"]
        student = self._login("proctor@example.org", "Student@123", "student")
        student_headers = {"Authorization": f"Bearer {student['token']}"}
        uid = student["user"]["id"]
        self.client.patch("/api/auth/change-password", headers=student_headers, json={
            "currentPassword": "Student@123", "newPassword": "Replacement123",
        }).raise_for_status()
        student = self._login("proctor@example.org", "Replacement123", "student")
        refreshed = self.client.post("/api/auth/refresh", json={
            "refreshToken": student["refreshToken"],
        }).json()["data"]
        self.assertEqual(refreshed["user"]["email"], "proctor@example.org")
        student_headers = {"Authorization": f"Bearer {student['token']}"}
        for path in ("/auth/me", "/users/" + uid):
            self.client.get("/api" + path, headers=student_headers).raise_for_status()
        for path in ("/users/stats", "/users?search=Proctor", "/exams/stats"):
            self.client.get("/api" + path, headers=headers).raise_for_status()
        self.assertEqual(self.client.get("/api/settings", headers=student_headers).status_code, 403)
        policy = self.client.get("/api/settings", headers=headers).json()["data"]
        self.assertEqual(policy["delivery"], {"email": False, "sms": False})
        self.assertIn("SMTP_HOST", policy["deliveryIssues"]["email"])
        self.assertIn("SMS_WEBHOOK_URL", policy["deliveryIssues"]["sms"])
        self.assertEqual(policy["deliveryQueue"], {})
        self.addCleanup(self.client.put, "/api/settings", json=policy, headers=headers)
        self.client.put("/api/settings", headers=headers, json={
            "institutionName": "", "maxExamDuration": 30, "proctor": {"audioMonitoring": False},
        }).raise_for_status()
        payload = dict(title="Proctor sitting", subject="Math", grade="12", duration=31,
                       passingMarks=50, scheduledAt="2099-01-01T00:00:00Z")
        self.assertEqual(self.client.post("/api/exams", headers=headers, json=payload).status_code, 400)
        payload["duration"] = 10
        settings = self.client.put("/api/settings", headers=headers, json={
            "proctor": {"eyeTracking": False},
        }).json()["data"]
        self.assertFalse(settings["proctor"]["audioMonitoring"])
        exam = self.client.post("/api/exams", headers=headers, json=payload).json()["data"]
        self.assertFalse(exam["proctorSettings"]["audioMonitoring"])
        eid = exam["id"]
        url = "/api/exams/" + eid
        changed = self.client.put(url, headers=headers, json={
            "proctorSettings": {"allowedFaces": 2},
        }).json()["data"]
        self.assertFalse(changed["proctorSettings"]["audioMonitoring"])
        self.assertEqual(changed["proctorSettings"]["allowedFaces"], 2)
        q = {"text": "Choose one", "options": [{"text": str(i), "isCorrect": i == 0} for i in range(4)]}
        question = self.client.post(url + "/questions", headers=headers, json=q).json()["data"]
        self.client.put(url + "/questions/" + question["id"], json=q, headers=headers).raise_for_status()
        self.client.patch(url + "/status", json={"status": "live"}, headers=headers).raise_for_status()
        attempt = self.client.post("/api/attempts", json={"examId": eid}, headers=student_headers).json()["data"]
        from app.socket_manager import _persist_flag
        flag = self.client.portal.call(_persist_flag, eid, attempt["id"], uid, {"type": "tab_switch"})
        for suffix in ("sessions", "flags"):
            data = self.client.get(f"/api/proctor/exam/{eid}/{suffix}", headers=headers).json()["data"]
            self.assertEqual(len(data), 1)
        self.client.patch("/api/proctor/flags/" + flag["id"] + "/resolve", headers=headers).raise_for_status()
        self.client.post("/api/proctor/terminate", headers=headers, json={"examId": eid, "studentId": uid}).raise_for_status()
        ranked = self.client.get("/api/results/exam/" + eid, headers=headers).json()["data"]
        self.assertEqual(ranked[0]["status"], "disqualified")
        self.assertIs(ranked[0]["passed"], False)
        self.assertIsNone(ranked[0]["rank"])
        self.client.put("/api/users/" + uid, headers=headers, json={"isActive": False}).raise_for_status()
        self.assertEqual(self.client.get("/api/auth/me", headers=student_headers).status_code, 401)

    def test_auto_disqualification_overrides_passing_score(self):
        from app.socket_manager import _persist_flag

        admin = self._login("admin@examai.in", "Admin@123", "admin")
        student = self._login("gurdeep@examai.in", "Student@123", "student")
        headers = {"Authorization": f"Bearer {admin['token']}"}
        student_headers = {"Authorization": f"Bearer {student['token']}"}
        exam = self.client.post("/api/exams", headers=headers, json={
            "title": "Automatic termination", "subject": "Math", "grade": "12",
            "duration": 15, "passingMarks": 50, "scheduledAt": "2099-01-01T00:00:00Z",
            "proctorSettings": {"autoDisqualifyOnFlags": 2},
            "questions": [{"text": "Choose zero", "options": [
                {"text": str(i), "isCorrect": i == 0} for i in range(4)
            ]}],
        }).json()["data"]
        eid = exam["id"]
        self.client.patch(f"/api/exams/{eid}/status", headers=headers, json={"status": "live"}).raise_for_status()
        attempt = self.client.post("/api/attempts", json={"examId": eid}, headers=student_headers).json()["data"]
        aid = attempt["id"]
        question = exam["questions"][0]
        self.client.patch(f"/api/attempts/{aid}/answer", headers=student_headers, json={
            "questionId": question["id"], "selectedOptionId": question["options"][0]["id"],
        }).raise_for_status()
        for expected in ("in_progress", "disqualified"):
            self.client.portal.call(_persist_flag, eid, aid, student["user"]["id"], {"type": "tab_switch"})
            attempts = self.client.get(f"/api/attempts/exam/{eid}", headers=headers).json()["data"]
            self.assertEqual(attempts[0]["status"], expected)
        result = self.client.post(f"/api/attempts/{aid}/submit", headers=student_headers).json()["data"]
        self.assertEqual(result["status"], "disqualified")
        self.assertEqual(result["percentage"], 100)
        self.assertIs(result["passed"], False)
        stats = self.client.get(f"/api/results/exam/{eid}/stats", headers=headers).json()["data"]
        self.assertEqual(stats["passRate"], 0)
        self.assertEqual(stats["attempted"], 0)
        self.assertEqual(stats["disqualified"], 1)
        self.assertEqual(stats["highestScore"], 0)

    def test_delete_unused_student(self):
        from app.models.user import User, UserRole

        owner = User(name="Test Owner", email="owner@example.org", role=UserRole.superadmin, password="OwnerTest123")
        owner.hash_password()
        self.client.portal.call(owner.insert)
        auth = self._login(owner.email, "OwnerTest123", "superadmin")
        headers = {"Authorization": f"Bearer {auth['token']}"}
        student = self.client.post("/api/auth/register", headers=self.staff_headers, json={
            "name": "Unused Student", "email": "unused@example.org", "password": "Student@123",
        }).json()["data"]
        url = "/api/users/" + student["user"]["id"]
        self.client.delete(url, headers=headers).raise_for_status()
        self.assertEqual(self.client.get(url, headers=headers).status_code, 404)

    def test_practice_and_daily_challenge_do_not_create_exam_attempts(self):
        student = self._login("gurdeep@examai.in", "Student@123", "student")
        headers = {"Authorization": f"Bearer {student['token']}"}
        before = self.client.get("/api/attempts/me", headers=headers).json()["data"]
        for mode, size in (("practice", 5), ("daily", 3)):
            url = f"/api/practice/start/{mode}"
            quiz = self.client.post(url, headers=headers).json()["data"]
            self.assertEqual(len(quiz["questions"]), size)
            self.assertNotIn("correct", quiz["questions"][0])
            submit_url = "/api/practice/" + quiz["id"] + "/submit"
            response = self.client.post(submit_url, headers=headers, json={"answers": [0] * size})
            response.raise_for_status()
            graded = response.json()["data"]
            self.assertEqual(graded["score"], sum(q["correct"] == 0 for q in graded["questions"]))
            retry = self.client.post(submit_url, headers=headers, json={"answers": [1] * size})
            self.assertEqual(retry.json()["data"], graded)
            reopened = self.client.post(url, headers=headers).json()["data"]
            if mode == "daily":
                self.assertEqual(reopened, graded)
                self.assertEqual(graded["streak"], 1)
            else:
                self.assertNotEqual(reopened["id"], quiz["id"])
        after = self.client.get("/api/attempts/me", headers=headers).json()["data"]
        self.assertEqual(before, after)

    def test_fractional_scores_are_counted_once(self):
        from app.controllers.results import _build_stats

        scores = [0, 40, 40.01, 59.99, 60, 69.99, 70, 79.99, 80, 89.99, 90, 100]
        stats = _build_stats([{"percentage": s} for s in scores], None)["data"]
        self.assertEqual([row["count"] for row in stats["distribution"]], [2] * 6)

    def test_verified_contacts_and_recovery(self):
        import re
        from unittest.mock import patch
        from app import notifications

        self.enterContext(patch.object(notifications, "transport_ready", return_value=True))
        email = self.enterContext(patch.object(notifications, "send_email"))
        sms = self.enterContext(patch.object(notifications, "send_sms"))

        def issue(purpose, contact):
            response = self.client.post("/api/auth/code/request", json={
                "destination": contact, "purpose": purpose,
            }).raise_for_status().json()["data"]
            msg = sms.call_args.args[1] if contact.startswith("+") else email.call_args.args[0]
            self.assertEqual(response["expiresIn"], 300)
            self.assertEqual(response["resendAfter"], 60)
            return {"challengeId": response["challengeId"], "code": re.search(r"[0-9]{6}", msg)[0]}

        def confirm(body):
            return self.client.post("/api/auth/code/confirm", json=body)

        for i, contact in enumerate(["newstudent@example.org", "+15550101991"]):
            registration = issue("register", contact)
            account = confirm(dict(registration, name="New Student", password="SamplePass1",
                                    institution="QA School", rollNumber=f"QA-{i}")).raise_for_status().json()["data"]
            self.assertEqual(account["user"]["role"], "student")
            self.assertEqual(account["user"]["phone" if i else "email"], contact)
            self.assertEqual(account["user"]["institution"], "QA School")
            self.assertEqual(confirm(registration).status_code, 400)
            self._login(contact, "SamplePass1", "student")
            login = issue("login", contact)
            self.assertEqual(confirm(login).raise_for_status().json()["data"]["user"]["id"], account["user"]["id"])
            reset = issue("reset", contact)
            self.assertTrue(confirm(dict(reset, password="NewPass123")).raise_for_status().json()["data"]["reset"])
            self.assertEqual(self.client.get("/api/auth/me", headers={
                "Authorization": "Bearer " + account["token"],
            }).status_code, 401)
            self._login(contact, "NewPass123", "student")

    def test_code_limits_and_expiry(self):
        import re
        from unittest.mock import patch
        from app import notifications
        self.enterContext(patch.object(notifications, "transport_ready", return_value=True))
        email = self.enterContext(patch.object(notifications, "send_email"))
        url = "/api/auth/code/request"
        body = {"destination": "limits@example.org", "purpose": "register"}
        first = self.client.post(url, json=body).raise_for_status().json()["data"]
        self.assertEqual(self.client.post(url, json=body).status_code, 429)
        valid = re.search(r"[0-9]{6}", email.call_args.args[0])[0]
        payload = {"challengeId": first["challengeId"], "name": "Example Student", "password": "SamplePass1",
                   "code": "000000" if valid != "000000" else "000001"}
        for _ in range(5):
            self.assertEqual(self.client.post("/api/auth/code/confirm", json=payload).status_code, 400)
        payload["code"] = valid
        self.assertEqual(self.client.post("/api/auth/code/confirm", json=payload).status_code, 400)
        with psycopg.connect(self.test_dsn) as db:
            db.execute("UPDATE login_codes SET issued_at=now()-interval '1 minute' WHERE id=%s", (first["challengeId"],))
        second = self.client.post(url, json=body).raise_for_status().json()["data"]
        self.assertNotEqual(first["challengeId"], second["challengeId"])
        with psycopg.connect(self.test_dsn) as db:
            db.execute("UPDATE login_codes SET expires_at=now() WHERE id=%s", (second["challengeId"],))
        payload.update(challengeId=second["challengeId"], code=re.search(r"[0-9]{6}", email.call_args.args[0])[0])
        self.assertEqual(self.client.post("/api/auth/code/confirm", json=payload).status_code, 400)

    def test_staff_email_and_authenticator(self):
        import pyotp
        import re
        import time
        from unittest.mock import patch
        from app import notifications
        from app.models.user import User, UserRole

        self.enterContext(patch.object(notifications, "transport_ready", return_value=True))
        send = self.enterContext(patch.object(notifications, "send_email"))
        owner = User(name="QA Owner", email="qa-owner@example.org", password="DemoPass11", role=UserRole.superadmin)
        owner.hash_password()
        self.client.portal.call(owner.insert)
        account = self._login(owner.email, "DemoPass11", "admin")
        headers = {"Authorization": "Bearer " + account["token"]}
        request = {"email": "invited@example.org", "purpose": "invite", "password": "DemoPass11"}
        challenge = self.client.post("/api/auth/admin/email", headers=headers, json=request).raise_for_status().json()["data"]
        self.assertIn(challenge["challengeId"], send.call_args.args[0])
        invited = self.client.post("/api/auth/code/confirm", json={
            "name": "Invited Staff", "password": "SamplePass1", "challengeId": challenge["challengeId"],
            "code": re.search(r"[0-9]{6}", send.call_args.args[0])[0],
        }).raise_for_status().json()["data"]
        self.assertEqual(invited["user"]["role"], "admin")
        staff = {"Authorization": "Bearer " + invited["token"]}
        recipients = "/api/auth/admin/recipients"
        self.assertEqual(self.client.put(recipients, headers=staff, json={"ids": []}).status_code, 403)
        self.client.put(recipients, headers=headers, json={"ids": [invited["user"]["id"]]}).raise_for_status()
        rows = self.client.get("/api/auth/admin/accounts", headers=headers).json()["data"]["accounts"]
        self.assertEqual([r["email"] for r in rows if r["selected"]], ["invited@example.org"])
        self.client.put(recipients, headers=headers, json={"ids": []}).raise_for_status()
        request.update(purpose="email", email="changed@example.org", password="SamplePass1")
        challenge = self.client.post("/api/auth/admin/email", headers=staff, json=request).raise_for_status().json()["data"]
        updated = self.client.post("/api/auth/admin/email/confirm", headers=staff, json={
            "challengeId": challenge["challengeId"], "code": re.search(r"[0-9]{6}", send.call_args.args[0])[0],
        }).raise_for_status().json()["data"]
        self.assertEqual(updated["user"]["email"], "changed@example.org")
        path = "/api/auth/authenticator"
        setup = self.client.post(path, headers=headers, json={
            "action": "setup", "password": "DemoPass11",
        }).raise_for_status().json()["data"]
        self.assertTrue(setup["qr"].startswith("data:image/svg+xml;base64,"))
        generator = pyotp.TOTP(setup["secret"])
        now = int(time.time())
        activated = self.client.post(path, headers=headers, json={
            "action": "enable", "password": "DemoPass11", "code": generator.at(now),
        }).raise_for_status().json()["data"]
        self.assertTrue(activated["user"]["authenticatorEnabled"])
        login = {"email": owner.email, "password": "DemoPass11", "role": "admin"}
        self.assertEqual(self.client.post("/api/auth/login", json=login).json()["code"], "MFA_REQUIRED")
        login["authenticatorCode"] = generator.at(now + 30)
        self.client.post("/api/auth/login", json=login).raise_for_status()
        self.assertEqual(self.client.post("/api/auth/login", json=login).json()["code"], "MFA_INVALID")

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
        question_url = url + "/questions/" + draft.json()["data"]["questions"][0]["id"]
        self.client.delete(question_url, headers=headers).raise_for_status()
        self.assertEqual(self.client.get(url, headers=headers).json()["data"]["questions"], [])
        self.assertEqual(self.client.delete(question_url, headers=headers).status_code, 404)
        self.client.delete(url, headers=headers).raise_for_status()
        self.assertEqual(self.client.get(url, headers=headers).status_code, 404)


if __name__ == "__main__":
    unittest.main()
