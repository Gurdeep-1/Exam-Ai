"""Run an isolated browser verification or interactive demo. No real email or SMS."""
import argparse
import os
import subprocess
from tempfile import TemporaryDirectory

from browser_flow import ROOT, test_server


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--demo", action="store_true")
    args = parser.parse_args()
    with TemporaryDirectory(prefix="examai-test-inbox-") as folder:
        with test_server(inbox=folder, legacy_admin=not args.demo) as (origin, password):
            if args.demo:
                print("Local demo only. Use synthetic names and contacts.", flush=True)
                print("Login", origin + "/login", flush=True)
                print("Demo administrator", "admin@example.org", password, flush=True)
                print("Private test email and SMS files", folder, flush=True)
                input("Press Enter to remove the demo database and inbox. ")
            else:
                subprocess.run(["node", "backend/tests/identity_flow.cjs"], cwd=ROOT, check=True,
                               env={**os.environ, "QA_ORIGIN": origin, "QA_PASSWORD": password,
                                    "QA_INBOX": folder}, timeout=140)


if __name__ == "__main__":
    main()
