"""Plan or publish selected QSARify source files from the local project."""

import argparse
import hashlib
import os
from pathlib import Path, PurePosixPath
import re
from time import monotonic, sleep


ROOT = Path(__file__).resolve().parents[2]
DEPLOY = ROOT / "deploy" / "huggingface"
TOKEN_PATH = Path(r"D:\AI Agents\VS Code\Bioinformatics\AD_snRNA_Atlas_Project\credentials\hf_token_new_account.txt")
REPOS = {
    "staging": "xHaMMaDy/qsarify-hf-staging",
    "production": "xHaMMaDy/qsarify",
    "model-worker": "xHaMMaDy/qsarify-model-worker",
}
WEB_FILES = {
    "frontend/package.json", "frontend/pnpm-lock.yaml", "frontend/pnpm-workspace.yaml",
    "frontend/middleware.ts", "frontend/next-env.d.ts", "frontend/next.config.mjs",
    "frontend/postcss.config.mjs", "frontend/tailwind.config.js", "frontend/tsconfig.json",
    "frontend/.eslintrc.json", "backend/app.py", "backend/run.py", "backend/requirements-lock.txt",
    "backend/Model/final_tuned_model.pkl", "backend/Model/final_tuned_model.metadata.json",
    "backend/jobs/run_workspace_training_worker.py", "backend/jobs/run_workspace_collection_worker.py",
}
WEB_DIRS = {"frontend/app", "frontend/components", "frontend/hooks", "frontend/lib", "frontend/public",
            "frontend/styles", "backend/services", "backend/templates"}
WORKER_SERVICES = {"isolated_model_worker.py", "isolated_model_worker_server.py",
                   "applicability_domain.py", "workspace_training.py", "artifact_contract.py"}
WEB_CONFIG = {"Dockerfile", "README.md", ".dockerignore", "docker/start.sh", "docker/nginx.conf", "docker/storage_check.py"}
TOKEN_PATTERN = re.compile(
    rb"-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:hf_[A-Za-z0-9]{25,}|cfat_[A-Za-z0-9_-]{20,}|"
    rb"sk-or-v1-[A-Za-z0-9]{40,}|sb_secret_[A-Za-z0-9_-]{15,}|sbp_[A-Fa-f0-9]{30,})\b"
    rb"|postgres(?:ql)?://[^\s:@]+:[^\s@]+@"
)
PUBLIC_ORIGINS = ("https://qsarify.com", "https://www.qsarify.com")
ASSET_TYPES = {".css", ".gif", ".ico", ".jpeg", ".jpg", ".js", ".json", ".md", ".mjs", ".png",
               ".svg", ".ts", ".tsx", ".txt", ".webp", ".woff", ".woff2", ".html", ".xml", ".pdf"}
FRONTEND_PY_ASSETS = {"frontend/app/DataCollection/curate_collection.py"}


class ReleaseError(Exception):
    pass


def source_path(target, name):
    normalized = name.replace("\\", "/")
    relative = PurePosixPath(normalized)
    if (relative.is_absolute() or normalized != relative.as_posix()
            or any(part in {"..", "node_modules", "__pycache__"} or ":" in part for part in relative.parts)):
        raise ReleaseError(f"Invalid release path: {name}")
    if target == "model-worker":
        if normalized in {"Dockerfile", "README.md"}:
            return DEPLOY / target / normalized
        if normalized == "requirements.txt":
            return ROOT / "backend" / "requirements-lock.txt"
        if len(relative.parts) == 2 and relative.parts[0] == "services" and relative.name in WORKER_SERVICES:
            return ROOT / "backend" / relative
    else:
        if normalized in WEB_CONFIG:
            return DEPLOY / "web" / relative
        if normalized in WEB_FILES:
            return ROOT / relative
        if ("/".join(relative.parts[:2]) in WEB_DIRS and len(relative.parts) > 2
                and all(not part.startswith(".") for part in relative.parts[2:])):
            suffix = relative.suffix.lower()
            if (relative.parts[0] == "frontend" and (suffix in ASSET_TYPES
                                                       or normalized in FRONTEND_PY_ASSETS)
                    or relative.parts[0] == "backend" and suffix in {".py", ".html"}):
                return ROOT / relative
    raise ReleaseError(f"Path is outside the {target} deployment manifest: {name}")


def snapshot_file(path):
    if not path.is_file() or not path.resolve().is_relative_to(ROOT.resolve()):
        raise ReleaseError(f"Missing or invalid local file: {path.relative_to(ROOT).as_posix()}")
    data = path.read_bytes()
    if path.suffix.lower() not in {".pkl", ".pdf", ".png", ".jpg", ".jpeg", ".webp", ".woff", ".woff2", ".ico", ".gif"}:
        if TOKEN_PATTERN.search(data):
            raise ReleaseError(f"Credential pattern in {path.relative_to(ROOT).as_posix()}")
    return data


def matches(remote, data, name):
    entry = remote.get(name)
    if entry is None:
        return False
    if entry.lfs:
        return entry.lfs.sha256 == hashlib.sha256(data).hexdigest()
    blob = b"blob " + str(len(data)).encode("ascii") + b"\0" + data
    return entry.blob_id == hashlib.sha1(blob).hexdigest()


def files_for(info):
    return {entry.rfilename: entry for entry in info.siblings or ()}


def smoke(api, target, info):
    import requests

    def get(origin, path, auth=None):
        return requests.get(origin + path, headers=auth, timeout=25, allow_redirects=False)

    if target == "model-worker":
        result = get(info.host, "/health")
        if not result.ok or result.json().get("worker") != "isolated_model":
            raise ReleaseError("Model worker health check failed")
        gate = requests.post(info.host + "/v1/execute", json={}, timeout=15, allow_redirects=False)
        if gate.status_code != 401:
            raise ReleaseError("Model worker did not reject an unauthenticated request")
        return
    auth = api._build_hf_headers() if target == "staging" else None
    health = get(info.host, "/health", auth)
    if health.status_code != 200 or health.json().get("status") != "ok":
        raise ReleaseError("Flask health check failed")
    origins = PUBLIC_ORIGINS if target == "production" else (info.host,)
    for origin in origins:
        page = get(origin, "/ADPredictModel", auth)
        if page.status_code != 200 or "Predict Activity" not in page.text:
            raise ReleaseError(f"Prediction page health check failed on {origin}")


def wait_for_release(api, target, revision):
    repo = REPOS[target]
    started = monotonic()
    while monotonic() - started < 1200:
        info = api.space_info(repo, timeout=15)
        if info.sha != revision:
            raise ReleaseError("The Space branch changed during the release")
        stage = str(info.runtime.stage)
        if stage in {"BUILD_ERROR", "RUNTIME_ERROR", "CONFIG_ERROR", "PAUSED", "STOPPED"}:
            raise ReleaseError(f"Space reported {stage}. Check its build and runtime logs.")
        if stage == "RUNNING" and monotonic() - started >= 20:
            smoke(api, target, info)
            print(f"{target} {revision} is running and passed the smoke checks.")
            return
        sleep(8)
    raise ReleaseError("Space did not reach RUNNING before the release timeout")


def authenticated_api():
    if "HF_TOKEN" not in os.environ and "HF_TOKEN_PATH" not in os.environ and TOKEN_PATH.is_file():
        os.environ["HF_TOKEN_PATH"] = str(TOKEN_PATH)
    from huggingface_hub import HfApi

    return HfApi()


def release(args):
    api = authenticated_api()
    from huggingface_hub import CommitOperationAdd

    target = args.target
    repo = REPOS[target]
    info = api.space_info(repo, files_metadata=True, timeout=20)
    remote = files_for(info)
    if args.apply and not args.path:
        raise ReleaseError("--apply requires at least one explicitly selected Space path")
    selected = {}
    for name in dict.fromkeys(file.replace("\\", "/") for file in args.path or []):
        selected[name] = snapshot_file(source_path(target, name))
    if not args.path:
        for name in remote:
            try:
                path = source_path(target, name)
            except ReleaseError:
                continue
            if path.is_file():
                selected[name] = snapshot_file(path)
    changes = {name: data for name, data in selected.items() if not matches(remote, data, name)}
    print(f"{target} {repo} at {info.sha} ({info.runtime.stage})")
    for name in sorted(changes):
        print(("change " if name in remote else "add    ") + name)
    if args.apply and info.runtime.stage != "RUNNING":
        raise ReleaseError("Wait for the destination's current release to reach RUNNING before applying")
    if not changes:
        print("Selected files already match the Space revision.")
        if args.apply:
            smoke(api, target, info)
            print("Smoke checks passed.")
        return
    if not args.apply:
        print("Plan only. No Space settings or repositories were changed.")
        return
    if target == "production":
        staging = api.space_info(REPOS["staging"], files_metadata=True, timeout=20)
        staging_files = files_for(staging)
        if staging.runtime.stage != "RUNNING" or not all(matches(staging_files, data, name) for name, data in changes.items()):
            raise ReleaseError("Publish this exact selection to staging and wait for its build before production")
        smoke(api, "staging", staging)
        if api.space_info(REPOS["staging"], timeout=15).sha != staging.sha:
            raise ReleaseError("Staging changed during the promotion checks")
    operations = [CommitOperationAdd(name, data) for name, data in sorted(changes.items())]
    response = api.create_commit(repo, operations=operations, repo_type="space", parent_commit=info.sha,
                                 commit_message=args.message)
    print(f"Committed {response.oid}. Waiting for Hugging Face to build.", flush=True)
    wait_for_release(api, target, response.oid)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", choices=REPOS, default="staging")
    parser.add_argument("--path", action="append", help="Space-relative file path. Repeat to select more files.")
    parser.add_argument("--apply", action="store_true", help="Commit selected changes and wait for smoke checks.")
    parser.add_argument("--message", default="Deploy QSARify update")
    try:
        release(parser.parse_args())
    except ReleaseError as error:
        parser.exit(1, f"{error}\n")
    except Exception as error:
        response = getattr(error, "response", None)
        suffix = f" HTTP {response.status_code}" if response is not None else ""
        parser.exit(1, f"Release stopped: {type(error).__name__}{suffix}.\n")


if __name__ == "__main__":
    main()
