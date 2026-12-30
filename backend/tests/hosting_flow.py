"""Verify the static SPA and the API on distinct origins without publishing anything."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread

from browser_flow import ROOT, test_server


class Frontend(SimpleHTTPRequestHandler):
    def do_GET(self):
        if not Path(self.translate_path(self.path)).is_file():
            self.path = "/index.html"
        super().do_GET()

    def log_message(self, *args):
        pass


def main():
    with TemporaryDirectory() as folder, ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(Frontend, directory=folder)
    ) as server:
        frontend = f"http://127.0.0.1:{server.server_port}"
        with test_server(client_url=frontend + "/") as (api, password):
            env = {**os.environ, "VITE_BACKEND_URL": api + "/", "NODE_ENV": "production"}
            subprocess.run(["node", "node_modules/vite/bin/vite.js", "build", "--outDir", folder],
                           cwd=ROOT, env=env, check=True, stdout=subprocess.DEVNULL, timeout=90)
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                subprocess.run(["node", "backend/tests/hosting_flow.cjs"], cwd=ROOT, check=True,
                               env={**os.environ, "QA_ORIGIN": frontend, "QA_API": api,
                                    "QA_PASSWORD": password}, timeout=60)
            finally:
                server.shutdown()
                thread.join()


if __name__ == "__main__":
    main()
