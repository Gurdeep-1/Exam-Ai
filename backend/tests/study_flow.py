"""Optional test using a real local Ollama model and disposable students."""
import os
import subprocess

import httpx

from browser_flow import ROOT, test_server


def run(origin, password):
    with httpx.Client(base_url=origin + "/api", trust_env=False) as api:
        def post(path, **data):
            return api.post(path, json=data).raise_for_status().json()["data"]

        def login(role):
            result = post("/auth/login", email=f"{role}@example.org", password=password, role=role)
            api.headers["Authorization"] = "Bearer " + result["token"]

        login("admin")
        post("/auth/register", name="Test Learner", email="student@example.org", password=password)
        exam = post("/exams", title="Geometry essentials", subject="Basic geometry", grade="6",
                    duration=15, passingMarks=50, scheduledAt="2020-01-01T00:00:00Z",
                    questions=[{"text": "How many sides does a triangle have?", "options": [
                        {"text": str(n), "isCorrect": n == 3} for n in range(2, 6)]}])
        api.patch("/exams/" + exam["id"] + "/publish").raise_for_status()
        login("student")
        attempt = post("/attempts", examId=exam["id"])
        q = exam["questions"][0]
        api.patch(f"/attempts/{attempt['id']}/answer", json={
            "questionId": q["id"], "selectedOptionId": q["options"][0]["id"],
        }).raise_for_status()
        assert post(f"/attempts/{attempt['id']}/submit")["score"] == 0
        subprocess.run(["node", "backend/tests/study_flow.cjs"], cwd=ROOT, check=True, timeout=720,
                       env={**os.environ, "QA_ORIGIN": origin, "QA_PASSWORD": password, "QA_ID": attempt["id"]})


if __name__ == "__main__":
    if not os.getenv("OLLAMA_MODEL"):
        raise RuntimeError("Set OLLAMA_MODEL to an installed local model")
    with test_server() as server:
        run(*server)
