"""Run the production build with a temporary PostgreSQL schema and simulated devices."""
import os
import socket
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

import httpx
import psycopg
from dotenv import dotenv_values
from psycopg import sql
from psycopg.conninfo import make_conninfo

ROOT = Path(__file__).resolve().parents[2]


@contextmanager
def test_server(*, students=0, inbox=None, legacy_admin=False, client_url=None):
    dsn = os.environ.get("TEST_DATABASE_URL") or dotenv_values(ROOT / ".env").get("TEST_DATABASE_URL")
    if not dsn:
        raise RuntimeError("A dedicated TEST_DATABASE_URL is required")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    schema = ("exam_load_" if students else "browser_") + uuid4().hex
    origin = f"http://127.0.0.1:{port}"
    password = uuid4().hex
    env = {
        **os.environ,
        "DATABASE_URL": make_conninfo(dsn, options=f"-c search_path={schema}"),
        "CLIENT_URL": client_url or origin,
        "NODE_ENV": "production",
        "BREVO_API_KEY": "", "SMTP_HOST": "",
        "SMS_WEBHOOK_URL": "",
        "BOOTSTRAP_ADMIN_NAME": "Browser Admin",
        "BOOTSTRAP_ADMIN_EMAIL": "admin@example.org",
        "BOOTSTRAP_ADMIN_PASSWORD": password,
        "JWT_SECRET": uuid4().hex,
        "JWT_REFRESH_SECRET": uuid4().hex,
    }
    target = "main:socket_app"
    if inbox is not None:
        target = "identity_inbox:socket_app"
        env.update({
            "PYTHONPATH": str(ROOT / "backend/tests"),
            "QA_INBOX": str(inbox),
            "SMTP_HOST": "mail.example.org", "SMTP_PORT": "587",
            "SMTP_USER": "", "SMTP_PASSWORD": "", "SMTP_FROM": "sender@example.org",
            "NOTIFICATION_EMAIL": "", "SMS_TO": "", "SMS_WEBHOOK_TOKEN": "synthetic",
            "SMS_WEBHOOK_URL": "https://sms.example.org/send",
        })
    with psycopg.connect(dsn, autocommit=True) as conn:
        conn.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
        try:
            server = subprocess.Popen(
                [sys.executable, "-m", "uvicorn", target, "--host", "127.0.0.1",
                 "--port", str(port), "--log-level", "warning"],
                cwd=ROOT / "backend", env=env, stdout=subprocess.DEVNULL,
            )
            try:
                for _ in range(100):
                    if server.poll() is not None:
                        raise RuntimeError("Test server stopped during startup")
                    try:
                        if httpx.get(origin + "/api/health", trust_env=False).is_success:
                            break
                    except httpx.ConnectError:
                        pass
                    time.sleep(0.1)
                else:
                    raise RuntimeError("Test server did not start")
                if legacy_admin:
                    conn.execute(sql.SQL("UPDATE {}.users SET role='admin' WHERE role='superadmin'")
                                 .format(sql.Identifier(schema)))
                if students:
                    import bcrypt

                    password_hash = bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()
                    conn.execute(sql.SQL("""
                        INSERT INTO {}.users
                            (id, name, email, password, role, is_active, created_at, updated_at)
                        SELECT 'student-' || i, 'Student ' || i, 'student-' || i || '@example.org',
                               %s, 'student', true, now(), now()
                        FROM generate_series(1, %s) AS i
                    """).format(sql.Identifier(schema)), (password_hash, students))
                yield origin, password
            finally:
                server.terminate()
                server.wait(timeout=15)
        finally:
            conn.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(schema)))


def run(origin, password):
    with httpx.Client(base_url=origin + "/api", trust_env=False) as api:
        def post(path, **data):
            return api.post(path, json=data).raise_for_status().json()["data"]

        def exam(title, prompt, media):
            data = post(
                "/exams", title=title, subject="Math", grade="12", duration=10, passingMarks=50,
                scheduledAt="2020-01-01T00:00:00Z" if media else "2099-01-01T00:00:00Z",
                questions=[{"text": prompt, "options": [
                    {"text": t, "isCorrect": t == "Four"} for t in ("Three", "Four", "Five", "Six")
                ]}],
                proctorSettings={"faceDetection": True, "eyeTracking": True, "audioMonitoring": True}
                if media else None,
            )
            assert data["proctorSettings"]["faceDetection"] == media
            url = "/exams/" + data["id"]
            if media:
                api.patch(url + "/publish").raise_for_status()
            else:
                api.patch(url + "/status", json={"status": "live"}).raise_for_status()
            return data["id"]

        admin = post("/auth/login", email="admin@example.org", password=password, role="admin")
        api.headers["Authorization"] = "Bearer " + admin["token"]
        post("/auth/register", email="student@example.org", password=password, name="Browser Student")
        api.put("/settings", json={"proctor": {
            "faceDetection": False, "eyeTracking": False, "audioMonitoring": False,
        }}).raise_for_status()
        browser_env = {
            **os.environ, "QA_ORIGIN": origin, "QA_PASSWORD": password,
            "QA_EXAM": exam("Browser verification", "Two plus two?", False),
            "QA_MEDIA": exam("Media verification", "Media test?", True),
            "QA_DENIED": exam("Device unavailable", "Camera test?", True),
        }
        subprocess.run(["node", "backend/tests/browser_flow.cjs"], cwd=ROOT,
                       env=browser_env, check=True, timeout=150)


if __name__ == "__main__":
    with test_server() as (origin, password):
        run(origin, password)
