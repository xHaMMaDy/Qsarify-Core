import argparse
import base64
import hashlib
import json
import sys
from time import monotonic, sleep
from urllib.parse import quote
from uuid import uuid4

import requests

from check_preview import PROJECT, make_session
from release_space import REPOS, ROOT, authenticated_api

sys.path.insert(0, str(ROOT / "backend"))
from services.artifact_storage import workspace_artifact_relative


BUCKET = "xHaMMaDy/qsarify-migration-staging"


class CheckFailure(Exception):
    pass


def checked(response, label, expected):
    if response.status_code not in expected:
        try:
            body = response.json()
        except ValueError:
            body = {}
        code = body.get("code") if isinstance(body, dict) else None
        detail = body.get("error") if isinstance(body, dict) else None
        if isinstance(detail, str) and len(detail) < 180 and not any(marker in detail for marker in ("http", "Bearer", "token")):
            code = code or detail
        raise CheckFailure(f"{label}: HTTP {response.status_code}, code {code}")
    return response


def check(production):
    api = authenticated_api()
    target = "production" if production else "staging"
    info = api.space_info(REPOS[target], timeout=12)
    if not hasattr(api, "list_bucket_tree"):
        raise CheckFailure("Install the deployment requirements before checking Workspace artifacts")
    if info.runtime.stage != "RUNNING":
        raise CheckFailure(f"Space runtime is {info.runtime.stage}")
    origin = info.host
    hf_headers = api._build_hf_headers()
    web_headers = {} if production else hf_headers
    checked(requests.get(origin + "/health", headers=web_headers, timeout=12), "Space health", {200})
    auth, admin, uid, session = make_session()
    db = auth.removesuffix("/auth/v1") + "/rest/v1"
    rest_headers = {**admin, "Prefer": "return=representation"}
    workspace = str(uuid4())
    bucket_prefix = f"models/user_{uid}/trained-models/study_{workspace}"
    encoded = "base64-" + base64.urlsafe_b64encode(json.dumps(session, separators=(",", ":")).encode()).decode().rstrip("=")
    cookie_name = f"sb-{PROJECT}-auth-token"
    cookies = {cookie_name: encoded} if len(encoded) < 3000 else {
        f"{cookie_name}.{index // 3000}": encoded[index:index + 3000] for index in range(0, len(encoded), 3000)
    }
    def rest(method, table, *, payload=None, params=None, expected=(200, 201, 204)):
        response = requests.request(method, db + "/" + table, headers=rest_headers, params=params, json=payload, timeout=20)
        return checked(response, method + " " + table, expected)

    def create(table, **values):
        record = rest("POST", table, payload={"user_id": uid, **values}).json()[0]
        return record["id"]

    def app(method, path, *, payload=None, expected=(200,)):
        response = requests.request(method, origin + path, headers=web_headers,
                                    cookies=cookies, json=payload, timeout=50, allow_redirects=False)
        return checked(response, f"{method} {path.split('/')[-1]}", expected)

    base = f"/api/target-intelligence/workspaces/{workspace}"
    run_id = None
    try:
        create("ti_workspaces", id=workspace, name="HF migration smoke test")
        source_run = create("ti_runs", question="Synthetic migration fixture", access_mode="authenticated_only", status="completed")
        report = create("ti_reports", run_id=source_run, report_version="hf-migration-smoke-v1", report={"synthetic": True})
        target = create("ti_workspace_targets", workspace_id=workspace, report_id=report,
                        target_key="synthetic-qa", target_snapshot={"display_name": "Synthetic QA fixture"}, added_by=uid)
        records = [
            {"smiles": smiles, "bioactivity_class": "Active" if index % 2 else "Inactive", "scaffold": f"test-{index}"}
            for index, smiles in enumerate(("CCO", "CCN", "CCC", "CCCl", "CCBr", "C1CCCCC1", "c1ccccc1", "COC", "CNC", "CC(=O)O"))
        ]
        dataset = create("ti_training_datasets", workspace_id=workspace, workspace_target_id=target,
                         status="ready_for_training", record_count=len(records), records=records, curated_records=records)
        response = app("POST", base + "/training-runs", expected=(202,), payload={
            "confirm_training": True, "dataset_ids": [dataset], "task_type": "classification",
            "architecture": "separate_models", "model_names": ["random_forest"],
        }).json()
        run_id = response["run"]["id"]
        run_endpoint = f"{base}/training-runs/{run_id}"
        print("Authenticated Workspace created a durable queued training run.", flush=True)
        if not production:
            app("POST", run_endpoint + "/execute", expected=(202, 409))
        deadline = monotonic() + 135
        while monotonic() < deadline:
            run = app("GET", run_endpoint).json()["run"]
            if run["status"] in {"failed", "cancelled", "expired"}:
                detail = str(run.get("last_error") or "")[:260]
                if "https://" in detail:
                    detail = detail.split("https://", 1)[0]
                raise CheckFailure(f"Training {run['status']}: {detail}")
            if run["status"] == "ready_for_review":
                break
            sleep(4)
        else:
            raise CheckFailure("Training did not reach review state in 135 seconds")
        artifact_id, = run["artifact_ids"]
        artifact = rest("GET", "ti_model_artifacts", params={
            "id": f"eq.{artifact_id}", "user_id": f"eq.{uid}",
            "select": "storage_key,checksum_sha256,artifact_size_bytes",
        }).json()[0]
        model_key = "models/" + workspace_artifact_relative(artifact["storage_key"], uid).as_posix()
        bucket_url = f"https://huggingface.co/buckets/{BUCKET}/resolve/{quote(model_key)}"
        deadline = monotonic() + 50
        while monotonic() < deadline:
            downloaded = requests.get(bucket_url, headers=hf_headers, timeout=12)
            if downloaded.ok:
                break
            sleep(3)
        checked(downloaded, "Durable bucket artifact", {200})
        if (len(downloaded.content) != artifact["artifact_size_bytes"]
                or hashlib.sha256(downloaded.content).hexdigest() != artifact["checksum_sha256"]):
            raise CheckFailure("Stored model differs from registered artifact")
        print("Training reached ready_for_review and the stored joblib checksum matched.", flush=True)

        app("PATCH", base + "/artifacts", payload={"artifact_id": artifact_id, "status": "approved"})
        created = app("POST", base + "/deployments", expected=(201,), payload={
            "artifact_id": artifact_id, "confirm_deployment": True, "name": "HF migration smoke test",
            "visibility": "unlisted", "allow_public_predictions": False, "allow_public_download": False,
        }).json()["deployment"]
        predicted = app("POST", base + f"/deployments/{created['id']}/predict", payload={"smiles": ["CCO"]}).json()
        if predicted["results"][0].get("prediction") not in {"Active", "Inactive"}:
            raise CheckFailure("Model worker did not return a classification")
        print("Generated artifact was approved, validated and used for a Workspace prediction.", flush=True)
        manifest = app("GET", base + f"/artifacts/{artifact_id}/download?kind=manifest").json()
        if manifest.get("model_sha256") != artifact["checksum_sha256"]:
            raise CheckFailure("Downloaded manifest checksum differs from the registry")
        print("Owner artifact download returned the stored manifest.", flush=True)
    finally:
        if run_id:
            result = rest("GET", "ti_training_runs", params={"id": f"eq.{run_id}", "user_id": f"eq.{uid}", "select": "status"}).json()
            if result and result[0]["status"] in {"queued", "validating", "training", "evaluating"}:
                rest("PATCH", "ti_training_runs", params={"id": f"eq.{run_id}", "user_id": f"eq.{uid}"}, payload={"cancel_requested": True})
                sleep(15)
        rest("DELETE", "ti_workspaces", params={"id": f"eq.{workspace}", "user_id": f"eq.{uid}"})
        deleted = requests.delete(auth + "/admin/users/" + uid, headers=admin, timeout=20)
        checked(deleted, "Delete temporary QA account", {200, 204})
        entries = list(api.list_bucket_tree(BUCKET, prefix=bucket_prefix, recursive=True))
        paths = [entry.path for entry in entries if getattr(entry, "size", None) is not None]
        if paths:
            if not all(path.startswith(bucket_prefix + "/") for path in paths):
                raise CheckFailure("Temporary artifact cleanup scope did not match")
            api.batch_bucket_files(BUCKET, delete=paths)
        rows = rest("GET", "ti_workspaces", params={"id": f"eq.{workspace}", "select": "id"}).json()
        if rows:
            raise CheckFailure("Temporary workspace cleanup was not confirmed")
        print("Temporary account, workspace and generated test artifacts were removed.", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--production", action="store_true")
    args = parser.parse_args()
    try:
        check(args.production)
    except CheckFailure as exc:
        print(str(exc), flush=True)
        raise SystemExit(1)
    except Exception as exc:
        response = getattr(exc, "response", None)
        print("Workspace check stopped", type(exc).__name__, getattr(response, "status_code", None), flush=True)
        raise SystemExit(1)
