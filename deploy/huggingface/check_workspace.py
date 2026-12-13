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


class CheckInconclusive(Exception):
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


def require_staging_start(response, run_id):
    # A shared poller can claim the row before either the Next.js or Flask check.
    body = response.json()
    if response.status_code == 409:
        message = str(body.get("error", "")).removesuffix(".")
        claimed_states = ("validating", "training", "evaluating", "ready_for_review", "completed")
        if message in {f"Training run is already {state}" for state in claimed_states}:
            raise CheckInconclusive("Staging /execute HTTP 409: run already claimed on the shared queue")
        checked(response, "Staging /execute", {202})
    run = body.get("run") or {}
    if run.get("id") != run_id:
        raise CheckFailure("Staging /execute returned a missing or mismatched run ID")
    if run.get("already_running") is True or (run.get("status") == "queued" and "started" not in run):
        raise CheckInconclusive("Staging /execute HTTP 202: no direct start confirmed on the shared queue")
    if run.get("started") is not True or run.get("status") != "queued":
        raise CheckFailure("Unexpected staging /execute response")
    # The thread still has to win the atomic claim. Check the durable result below.
    print("Staging /execute HTTP 202 confirmed a new thread for this run.", flush=True)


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
            {"smiles": smiles, "bioactivity_class": "Active" if index % 2 else "Inactive"}
            for index, smiles in enumerate(("C1CCCCC1", "CC1CCCCC1", "c1ccccc1", "Cc1ccccc1",
                                            "C1COC1", "CC1COC1", "C1CC1", "CC1CC1", "CCO", "CCN"))
        ]
        def train(rows, *, version, expect_conflict=False):
            nonlocal run_id
            dataset = create("ti_training_datasets", workspace_id=workspace, workspace_target_id=target,
                             dataset_version=version, status="ready_for_training", record_count=len(rows),
                             records=rows, curated_records=rows)
            response = app("POST", base + "/training-runs", expected=(202,), payload={
                "confirm_training": True, "dataset_ids": [dataset], "task_type": "classification",
                "architecture": "separate_models", "model_names": ["random_forest"],
            }).json()
            run_id = response["run"]["id"]
            run_endpoint = f"{base}/training-runs/{run_id}"
            print(f"Authenticated Workspace queued training for dataset version {version}.", flush=True)
            if not production:
                execution = app("POST", run_endpoint + "/execute", expected=(202, 409))
                require_staging_start(execution, run_id)
            deadline = monotonic() + 135
            while monotonic() < deadline:
                run = app("GET", run_endpoint).json()["run"]
                if run.get("id") != run_id or run.get("dataset_ids") != [dataset]:
                    raise CheckFailure("Training status does not match the submitted run and dataset")
                if run["status"] == "failed" and expect_conflict:
                    mismatch = (f"Dataset {dataset}: Record 1: Scaffold mismatch for curated parent "
                                "'C1CCCCC1': expected 'C1CCCCC1', got 'c1ccccc1'")
                    if run.get("last_error") != mismatch or run.get("artifact_ids"):
                        raise CheckFailure("Conflicting keys failed for an unrelated reason or exposed a model")
                    print("Conflicting scaffold rejected before artifact registration.", flush=True)
                    return run
                if run["status"] in {"failed", "cancelled", "expired"}:
                    detail = str(run.get("last_error") or "")[:260]
                    if "https://" in detail:
                        detail = detail.split("https://", 1)[0]
                    raise CheckFailure(f"Training {run['status']}: {detail}")
                if run["status"] == "ready_for_review":
                    if expect_conflict:
                        raise CheckFailure("Training accepted a conflicting scaffold")
                    return run
                sleep(4)
            raise CheckFailure("Training did not reach review state in 135 seconds")

        # Dataset versions are unique per workspace target.
        train([{**records[0], "scaffold": "c1ccccc1"}, *records[1:]], version=1, expect_conflict=True)
        run = train(records, version=2)
        artifact_id, = run["artifact_ids"]
        artifact = rest("GET", "ti_model_artifacts", params={
            "id": f"eq.{artifact_id}", "user_id": f"eq.{uid}",
            "select": "storage_key,checksum_sha256,artifact_size_bytes,manifest",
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
        owner = app("GET", base + f"/artifacts/{artifact_id}/download?kind=manifest")
        manifest = owner.json()
        if manifest.get("model_sha256") != artifact["checksum_sha256"]:
            raise CheckFailure("Downloaded manifest checksum differs from the registry")
        if hashlib.sha256(owner.content).hexdigest() != artifact["manifest"].get("manifest_sha256"):
            raise CheckFailure("Owner sidecar differs from the registered digest")
        split = manifest.get("scaffold_split") or {}
        if (split.get("schema_version") != "workspace-scaffold-split-v1" or split.get("seed") != 13
                or split != artifact["manifest"].get("scaffold_split") or manifest.get("scaffold_count") != 5):
            raise CheckFailure("Missing or inconsistent five-scaffold split provenance")
        fitted = [row["curated_smiles"] for row in manifest["fitted_reference_rows"]]
        scaffolds = ["C1CCCCC1", "c1ccccc1", "C1COC1", "C1CC1", "__acyclic__"]
        expected = {row["smiles"]: scaffolds[i // 2] for i, row in enumerate(records)}
        if any(row["scaffold"] != expected.get(row["curated_smiles"]) for row in manifest["fitted_reference_rows"]):
            raise CheckFailure("Stored scaffold does not match the curated parent")
        queries = [row["smiles"] for row in records]
        if (len(fitted) != 8 or len(set(fitted)) != 8 or not set(fitted) < set(queries)
                or manifest["fitted_reference"]["target_counts"] != {"synthetic-qa": 8}):
            raise CheckFailure("Unexpected fitted membership for the five-scaffold fixture")
        if {expected[s] for s in fitted} & {expected[s] for s in set(expected) - set(fitted)}:
            raise CheckFailure("Scaffold overlap between fitted and held-out rows")
        group_keys = sorted(scaffolds)
        assignments = [
            {"record_index": i, "scaffold_group": group_keys.index(expected[smiles]),
             "partition": "fitted" if smiles in fitted else "test"}
            for i, smiles in enumerate(queries)
        ]
        if manifest.get("split_assignments") != assignments:
            raise CheckFailure("Owner split assignments disagree with fixture groups or fitted membership")
        results = app("POST", base + f"/deployments/{created['id']}/predict", payload={"smiles": queries}).json()["results"]
        if len(results) != len(queries):
            raise CheckFailure("The worker omitted prediction rows")
        for index, row in enumerate(results):
            ad = row.get("applicability_domain", {})
            if (row.get("prediction") not in {"Active", "Inactive"} or row.get("index") != index
                    or ad.get("reference_count") != 8 or ad.get("reference_scope") != "target_specific"
                    or ad.get("max_similarity") is None
                    or (ad["max_similarity"] == 1.0) != (queries[index] in fitted)):
                raise CheckFailure("Worker similarity disagrees with owner manifest membership")
        print("Both digests matched. Only the eight fitted queries scored 1.0.", flush=True)
        if (manifest.get("curation_policy") != "qsarify-parent-v1"
                or artifact["manifest"].get("curation_policy") != manifest["curation_policy"]):
            raise CheckFailure("Owner and registry curation policies must match the training policy")
        mixed = ["CCN", " ", "C1CC", "CC[NH3+].[Cl-]", "[Na+]", "NCC"]
        batch = app("POST", base + f"/deployments/{created['id']}/predict", payload={"smiles": mixed}).json()["results"]
        if len(batch) != len(mixed):
            raise CheckFailure("Mixed prediction changed the batch size")
        for index, row in enumerate(batch):
            if row.get("index") != index or row.get("smiles") != mixed[index]:
                raise CheckFailure("Mixed prediction lost an input position or submitted string")
            if index in (1, 2, 4):
                if (not row.get("error") or row.get("curated_smiles") is not None
                        or any(key in row for key in ("prediction", "prediction_value", "confidence",
                                                      "probability_active", "applicability_domain"))):
                    raise CheckFailure("Rejected structure was scored or lost its error")
            elif (row.get("curated_smiles") != "CCN" or "error" in row
                  or any(row.get(key) != results[-1][key] for key in
                         ("prediction", "prediction_value", "probability_active", "applicability_domain"))):
                raise CheckFailure("Equivalent parents disagree with the original CCN result")
        if len({batch[i]["error"] for i in (1, 2, 4)}) != 3:
            raise CheckFailure("Blank, invalid and excluded structures need distinct errors")
        print("Three equivalent inputs agreed. Blank, invalid and excluded rows had distinct errors and no scores.", flush=True)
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
    except CheckInconclusive as exc:
        print(f"INCONCLUSIVE: {exc}. Rerun the staging check.", flush=True)
        raise SystemExit(2)
    except CheckFailure as exc:
        print(str(exc), flush=True)
        raise SystemExit(1)
    except Exception as exc:
        response = getattr(exc, "response", None)
        print("Workspace check stopped", type(exc).__name__, getattr(response, "status_code", None), flush=True)
        raise SystemExit(1)
