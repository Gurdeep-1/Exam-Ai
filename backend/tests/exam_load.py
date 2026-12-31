"""Start an isolated, disposable ExamAI deployment for the concurrent exam test."""
import argparse
import os
import subprocess

from browser_flow import ROOT, test_server


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--students", type=int, default=250)
    parser.add_argument("--questions", type=int, default=10)
    parser.add_argument("--login-batch", type=int, default=8, help="Concurrent sign-ins per group (1–100)")
    parser.add_argument("--cold", action="store_true", help="Burst all first exam views and socket connects at once")
    args = parser.parse_args()
    if not (1 <= args.students <= 1000 and 1 <= args.questions <= 100):
        parser.error("Choose 1–1000 students and 1–100 questions")
    if not 1 <= args.login_batch <= 100:
        parser.error("Choose a login batch of 1–100")
    with test_server(students=args.students) as (origin, password):
        subprocess.run(
            ["node", "backend/tests/exam_load.cjs", origin, str(args.students), str(args.questions),
             "cold" if args.cold else "ramp", str(args.login_batch)],
            cwd=ROOT, env={**os.environ, "EXAM_TEST_PASSWORD": password},
            check=True, timeout=600,
        )


if __name__ == "__main__":
    main()
