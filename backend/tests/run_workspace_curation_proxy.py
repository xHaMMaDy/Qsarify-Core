"""Run the Study proxy regression against a disposable loopback Flask app."""

import logging
import os
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread

import dotenv
from werkzeug.serving import make_server


def main():
    root = Path(__file__).resolve().parents[2]
    sys.path.insert(0, str(root / "backend"))
    dotenv.load_dotenv = lambda *args, **kwargs: False
    with TemporaryDirectory(prefix="qsarify-curate-proxy-") as runtime:
        os.environ.update(
            FLASK_ENV="development",
            FLASK_SECRET_KEY="test-only",
            SUPABASE_URL="",
            QSARIFY_RUNTIME_DIR=runtime,
            QSARIFY_SESSION_DIR=runtime + "/sessions",
            QSARIFY_UPLOAD_FOLDER=runtime + "/uploads",
            QSARIFY_MODEL_FOLDER=runtime + "/models",
            QSARIFY_LOG_DIR=runtime + "/logs",
        )
        from app import app

        with make_server("127.0.0.1", 0, app) as server:
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                subprocess.run(
                    ["node", "app/api/target-intelligence/workspaces/[workspaceId]/datasets/[datasetId]/curate/route.test.cjs"],
                    cwd=root / "frontend",
                    env={**os.environ, "QSARIFY_TEST_FLASK_ORIGIN": f"http://127.0.0.1:{server.server_port}"},
                    timeout=60,
                    check=True,
                )
            finally:
                server.shutdown()
                thread.join()
                logging.shutdown()


if __name__ == "__main__":
    main()
