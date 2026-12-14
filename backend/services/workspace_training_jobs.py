"""Durable Target Modeling Workspace training jobs.

The web endpoint only claims/starts a job. The actual worker persists every
stage in Supabase so a retry or a separate worker process can recover without
trusting browser state.
"""

from __future__ import annotations

import os
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Mapping

from .activity_curation import LEGACY_ALIAS_COUNT, activity_measurements, endpoint_identity, has_activity, normalize_activity_records
from .dataset_curation import curate_normalized_dataset, regression_response_rows
from .target_intelligence_jobs import SupabaseWorkerStore
from .workspace_training import MODEL_NAMES, train_workspace_dataset, validate_workspace_source_scaffolds


class TrainingCancelled(Exception):
    """Raised when the durable run receives a cancellation request."""


_active_runs: set[tuple[str, int]] = set()
_active_lock = threading.Lock()


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _run(store: SupabaseWorkerStore, run_id: str) -> dict[str, Any] | None:
    rows = store.request("GET", "ti_training_runs", params={"id": f"eq.{run_id}", "limit": "1"}) or []
    return rows[0] if rows else None


_CHILDREN = {"separate_child": "separate_models", "pooled_child": "pooled_multitarget"}
_SUCCESS = {"ready_for_review", "completed"}
_ACTIVE = {"queued", "validating", "training", "evaluating", "cancelling"}


def _same_attempt(row, expected):
    return all(row.get(key) == expected.get(key) for key in (
        "id", "workspace_id", "user_id", "attempt_count", "execution_scope", "parent_run_id", "architecture", "task_type",
    ))


def _transition(store, row, status, *, publishing=False, **extra):
    # One conditional PATCH. Losing a comparison must never be followed by an
    # unconditional update, even on the exception path.
    params = {key: f"eq.{row[key]}" for key in (
        "id", "workspace_id", "user_id", "attempt_count", "execution_scope", "architecture", "task_type", "status",
    )}
    params["parent_run_id"] = f"eq.{row['parent_run_id']}" if row.get("parent_run_id") else "is.null"
    params["cancel_requested"] = "eq.true" if row["cancel_requested"] else "eq.false"
    if publishing:
        params["expires_at"] = f"gt.{_now()}"
    payload = {"status": status, "progress_stage": status, **extra}
    try:
        rows = store.request("PATCH", "ti_training_runs", params=params, payload=payload) or []
    except Exception:
        # A timeout can follow a committed write. Never adopt another worker's
        # claim. The temporary claim ID is cleared before fitting.
        live = _run(store, row["id"])
        if not live or not _same_attempt(live, row) or live.get("status") != status:
            raise
        rows = [live]
    if not rows:
        live = _run(store, row["id"])
        rows = [live] if live else []
    if (len(rows) != 1 or not _same_attempt(rows[0], row) or rows[0].get("status") != status
            or rows[0].get("cancel_requested") != payload.get("cancel_requested", row["cancel_requested"])):
        raise TrainingCancelled()
    if status == "validating" and rows[0].get("result_summary") != extra["result_summary"]:
        raise TrainingCancelled()
    return dict(rows[0])


def _check_cancel(store, expected):
    row = _run(store, expected["id"])
    if not row or not _same_attempt(row, expected) or row["status"] != expected["status"] or row["cancel_requested"]:
        raise TrainingCancelled()
    if row.get("expires_at") and datetime.fromisoformat(row["expires_at"].replace("Z", "+00:00")) <= datetime.now(timezone.utc):
        raise TrainingCancelled()


def _child_matches(child, root):
    return (child.get("parent_run_id") == root["id"] and child.get("id") and child["id"] != root["id"]
            and child.get("execution_scope") in _CHILDREN
            and child.get("architecture") == _CHILDREN[child["execution_scope"]]
            and type(child.get("attempt_count")) is int
            and all(child.get(key) == root.get(key) for key in (
                "workspace_id", "user_id", "task_type", "attempt_count", "dataset_ids", "model_names",
            )))


def _finish_unsuccessful(store, root, children, exc, audit):
    # A lost return representation can follow a committed publication. Only
    # terminate an active, still-owned attempt. Never rewrite a successful row.
    live = _run(store, root["id"])
    if not live or not _same_attempt(live, root) or live["status"] in _SUCCESS:
        return live
    # A queue reader can see children advanced by a different worker after
    # reading their queued parent. It has no claim on that worker's attempt.
    if root["status"] == "queued" and live["status"] != "queued":
        return live
    if live["status"] in _ACTIVE:
        cancelled = live["cancel_requested"] or live["status"] == "cancelling"
        expired = live.get("expires_at") and datetime.fromisoformat(live["expires_at"].replace("Z", "+00:00")) <= datetime.now(timezone.utc)
        status = "cancelled" if cancelled else "expired" if expired else "failed"
        message = "Cancelled by user" if cancelled else "Training run expired" if expired else str(exc)[:500] or "Training write could not be verified"
        try:
            live = _transition(store, live, status, completed_at=_now(), last_error=message,
                               cancel_requested=cancelled, artifact_ids=[], result_summary=audit,
                               progress_percent=100 if status == "failed" else 0,
                               warnings=[{"code": "training_failure", "message": message}] if status == "failed" else [])
        except TrainingCancelled:
            live = _run(store, root["id"])
            if not live or not _same_attempt(live, root):
                return live
            if live["status"] in _ACTIVE and live["cancel_requested"] and not cancelled:
                return _finish_unsuccessful(store, live, children, exc, audit)
    if live["status"] in {"cancelled", "expired", "failed"}:
        for child in children:
            current = _run(store, child["id"])
            if current and _same_attempt(current, child) and current["status"] in _ACTIVE | {"completed"}:
                try:
                    _transition(store, current, live["status"], completed_at=_now(), last_error=live.get("last_error"),
                                cancel_requested=live["cancel_requested"], artifact_ids=[], result_summary={}, progress_percent=0)
                except TrainingCancelled:
                    pass  # Already synchronized or retried.
    return live


def published_artifact_root(store: SupabaseWorkerStore, artifact: Mapping[str, Any]) -> dict[str, Any] | None:
    """Check persisted publication after the caller has authorized the artifact. No file access."""
    if (artifact.get("status") not in {"trained", "ready_for_review", "approved", "rejected", "deployed"}
            or not all(artifact.get(key) for key in ("id", "training_run_id", "workspace_id", "user_id", "model_family"))):
        return None
    source = _run(store, artifact["training_run_id"])
    if not source or source["id"] != artifact["training_run_id"] or source.get("cancel_requested") is not False:
        return None
    if any(source.get(key) != artifact.get(key) for key in ("workspace_id", "user_id", "task_type", "architecture")):
        return None
    if source.get("architecture") not in _CHILDREN.values() or source.get("task_type") not in {"classification", "regression"}:
        return None
    if "model_names" in source and (not isinstance(source["model_names"], list) or artifact["model_family"] not in source["model_names"]):
        return None
    if ("workspace_target_id" not in artifact or (source["architecture"] == "separate_models") != bool(artifact["workspace_target_id"])
            or (source["architecture"] == "pooled_multitarget" and artifact["workspace_target_id"] is not None)):
        return None
    if source.get("parent_run_id"):
        root = _run(store, source["parent_run_id"])
        if (not root or root.get("execution_scope") != "parent" or root.get("architecture") != "both"
                or source.get("status") != "completed" or not _child_matches(source, root)):
            return None
    elif source.get("execution_scope") == "single":
        root = source
    else:
        return None
    ids = root.get("artifact_ids")
    attempt = root.get("attempt_count")
    if (root.get("parent_run_id", "") is not None or root.get("status") not in _SUCCESS or root.get("cancel_requested") is not False
            or type(attempt) is not int or attempt < 0 or not isinstance(ids, list)
            or not all(isinstance(item, str) and item.strip() for item in ids)
            or len(set(ids)) != len(ids) or artifact["id"] not in ids):
        return None
    card = artifact.get("model_card", {})
    if (not isinstance(card, Mapping) or card.get("training_run_id", root["id"]) != root["id"]
            or card.get("architecture", source["architecture"]) != source["architecture"]
            or card.get("task_type", source["task_type"]) != source["task_type"]
            or type(card.get("attempt_count", attempt)) is not int or card.get("attempt_count", attempt) != attempt):
        return None
    # Old runs may predate the group summary. When present it must agree.
    summary = root.get("result_summary", {})
    if (not isinstance(summary, Mapping) or summary.get("architecture", root["architecture"]) != root["architecture"]
            or summary.get("task_type", root["task_type"]) != root["task_type"]
            or type(summary.get("attempt_count", attempt)) is not int or summary.get("attempt_count", attempt) != attempt):
        return None
    groups = summary.get("groups")
    if "groups" in summary and (not isinstance(groups, list) or not any(
        isinstance(group, Mapping) and "workspace_target_id" in group and group["workspace_target_id"] == artifact["workspace_target_id"]
        and group.get("architecture") == source["architecture"] and group.get("task_type") == source["task_type"]
        and isinstance(group.get("candidates"), Mapping) and isinstance(group["candidates"].get(artifact["model_family"]), Mapping)
        and group["candidates"][artifact["model_family"]].get("artifact_id", artifact["id"]) == artifact["id"]
        for group in groups
    )):
        return None
    return root


def _target_identity(target: Mapping[str, Any]) -> str:
    snapshot = target.get("target_snapshot") if isinstance(target.get("target_snapshot"), Mapping) else {}
    identifiers = snapshot.get("identifiers") if isinstance(snapshot.get("identifiers"), Mapping) else {}
    return str(identifiers.get("uniprot") or target.get("target_key") or target.get("id") or "")


def _load_training_inputs(
    store: SupabaseWorkerStore, run: Mapping[str, Any],
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    dataset_ids = [str(value) for value in (run.get("dataset_ids") or []) if isinstance(value, str)]
    if not dataset_ids:
        raise ValueError("Training run contains no dataset IDs")
    datasets = store.get_training_datasets_for_run(dataset_ids, str(run["workspace_id"]), str(run["user_id"]))
    if len(datasets) != len(set(dataset_ids)):
        raise ValueError("One or more training datasets are unavailable")
    target_ids = sorted({str(row.get("workspace_target_id")) for row in datasets if row.get("workspace_target_id")})
    targets = store.request("GET", "ti_workspace_targets", params={
        "select": "id,target_key,target_snapshot",
        "id": f"in.({','.join(target_ids)})",
        "workspace_id": f"eq.{run['workspace_id']}",
        "user_id": f"eq.{run['user_id']}",
    }) or []
    target_by_id = {str(row["id"]): row for row in targets}
    source_rows: list[dict[str, Any]] = []
    response_endpoints: dict[str, set[str]] = {}
    classification = run.get("task_type") != "regression"
    relevant_keys = ("curated_smiles", "smiles", "bioactivity_class", "pIC50")
    aliases = 0
    for dataset in datasets:
        if dataset.get("status") != "ready_for_training":
            raise ValueError(f"Dataset {dataset.get('id')} is not ready_for_training")
        target = target_by_id.get(str(dataset.get("workspace_target_id")))
        if not target:
            raise ValueError("Training dataset target ownership could not be verified")
        stored_records = dataset.get("records") or dataset.get("curated_records") or []
        try:
            records, converted = normalize_activity_records(
                [record for record in stored_records if isinstance(record, Mapping)],
            )
            validate_workspace_source_scaffolds(records)
        except ValueError as exc:
            raise ValueError(f"Dataset {dataset.get('id')}: {exc}") from None
        aliases += converted
        config = dataset.get("collection_config") or {}
        threshold = config.get("threshold_nm")
        identity = _target_identity(target)
        response = str(target["id"]) if run.get("architecture") == "separate_models" else "pooled"
        endpoints = response_endpoints.setdefault(response, set())
        for record in records:
            if has_activity(record):
                standard_type = record.get("standard_type") or config.get("activity_type")
                try:
                    measurements = activity_measurements(record)
                except ValueError:
                    continue  # Malformed measured records cannot supply a training label.
                for value in [standard_type, *(source.get("standard_type") for source in measurements)]:
                    if endpoint := endpoint_identity(value):
                        endpoints.add(endpoint)
                row_cutoff = record.get("activity_threshold_nm")
                source_rows.append({
                    **record,
                    "standard_type": standard_type,
                    "target_identity": identity,
                    "workspace_target_id": target["id"],
                    "target_key": target.get("target_key"),
                    "activity_threshold_nm": threshold if row_cutoff is None else row_cutoff,
                })
            else:
                item = dict(record)
                item.update(
                    target_identity=identity, workspace_target_id=target["id"], target_key=target.get("target_key"),
                )
                contributes = item.get("bioactivity_class") in ("Active", "Inactive") or (
                    not classification and item.get("pIC50") is not None
                )
                if contributes and (item.get("curated_smiles") or item.get("smiles")):
                    if endpoint := endpoint_identity(config.get("activity_type")):
                        endpoints.add(endpoint)
                source_rows.append(item)
        if len(endpoints) > 1:
            raise ValueError("Selected datasets contain incompatible activity endpoints for one training response.")
    curated, summary = curate_normalized_dataset(source_rows)
    feature_rows = curated if classification else regression_response_rows(curated)
    prepared = [
        {key: row[key] for key in (*relevant_keys, "target_identity", "workspace_target_id", "target_key") if key in row}
        for row in feature_rows
    ]
    activity_audit = {**summary, LEGACY_ALIAS_COUNT: aliases} if "conflicting_duplicate_groups" in summary or aliases else {}
    return prepared, activity_audit


def _safe_result(result: Mapping[str, Any]) -> dict[str, Any]:
    candidates = {}
    for name, candidate in (result.get("candidates") or {}).items():
        if not isinstance(candidate, Mapping):
            continue
        candidates[str(name)] = {
            "metrics": candidate.get("metrics") or {},
            "ad": candidate.get("ad") or {},
            "selection_score": candidate.get("selection_score"),
            **({"selection": candidate["selection"]} if "selection" in candidate else {}),
        }
    return {
        "task_type": result.get("task_type"),
        "architecture": result.get("architecture"),
        "target_vocabulary": result.get("target_vocabulary") or [],
        "train_records": result.get("train_records"),
        "test_records": result.get("test_records"),
        "scaffold_count": result.get("scaffold_count"),
        "best_model": result.get("best_model"),
        **({"selection": result["selection"]} if "selection" in result else {}),
        "candidates": candidates,
        "feature_schema": result.get("feature_schema") or {},
    }


def process_training_run(run_id: str, store: SupabaseWorkerStore | None = None, *, expected_attempt: int | None = None) -> dict[str, Any]:
    store = store or SupabaseWorkerStore()
    current = _run(store, run_id)
    if not current:
        raise ValueError("Training run not found")
    current = dict(current)
    if (current["id"] != run_id or current.get("status") != "queued" or current.get("parent_run_id", "") is not None
            or not current.get("workspace_id") or not current.get("user_id")
            or type(current.get("attempt_count")) is not int or current["attempt_count"] < 0
            or current.get("execution_scope") != ("parent" if current.get("architecture") == "both" else "single")
            or (expected_attempt is not None and current["attempt_count"] != expected_attempt)):
        return current
    children = []
    if current.get("architecture") == "both":
        children = store.request("GET", "ti_training_runs", params={"parent_run_id": f"eq.{run_id}", "order": "created_at.asc"}) or []
        if (len(children) != 2 or len({row.get("id") for row in children}) != 2
                or {row.get("execution_scope") for row in children} != set(_CHILDREN)
                or not all(_child_matches(row, current) and row.get("status") == "queued" and row.get("cancel_requested") is False for row in children)):
            # Legacy retries advanced only the parent. Never fit or rewrite
            # unverified scopes. Retire the queued root so the owner can retry.
            return _finish_unsuccessful(store, current, [], ValueError(
                "Training scopes do not match the queued attempt. Retry or start a new run."
            ), {})
    if current["cancel_requested"]:
        return _finish_unsuccessful(store, current, children, TrainingCancelled(), {})
    try:
        claimed = _transition(store, current, "validating", progress_percent=5, started_at=_now(),
                              artifact_ids=[], result_summary={"claim_id": str(uuid.uuid4())}, warnings=[], last_error=None, completed_at=None)
    except TrainingCancelled:
        return _run(store, run_id) or {"id": run_id, "status": "skipped"}
    audit_summary = {}
    try:
        _check_cancel(store, claimed)
        architecture = str(claimed.get("architecture") or "")
        task_type = str(claimed.get("task_type") or "")
        model_names = [str(value) for value in (claimed.get("model_names") or []) if isinstance(value, str)]
        if task_type not in {"classification", "regression"} or architecture not in {"separate_models", "pooled_multitarget", "both"} or not model_names or any(value not in MODEL_NAMES for value in model_names):
            raise ValueError("Training run settings failed deterministic validation")
        records, activity_audit = _load_training_inputs(store, claimed)
        if activity_audit:
            audit_summary["activity_curation"] = activity_audit
        if not records:
            raise ValueError("Selected datasets contain no training records")
        identities = sorted({str(row.get("target_identity") or "") for row in records if row.get("target_identity")})
        if architecture in {"pooled_multitarget", "both"} and len(identities) < 2:
            raise ValueError("Pooled training requires at least two selected target identities")
        claimed = _transition(store, claimed, "training", progress_percent=20, result_summary={})
        _check_cancel(store, claimed)
        result_groups: list[tuple[str | None, list[Mapping[str, Any]], dict[str, Any], str]] = []
        scopes: list[tuple[str, str]] = [(architecture, run_id)]
        if architecture == "both":
            child_by_scope = {str(row["execution_scope"]): str(row["id"]) for row in children}
            scopes = [("separate_models", child_by_scope["separate_child"]), ("pooled_multitarget", child_by_scope["pooled_child"])]
            children = [_transition(store, row, "training", progress_percent=20, started_at=_now()) for row in children]
        for scope, artifact_run_id in scopes:
            _check_cancel(store, claimed)
            if scope == "pooled_multitarget":
                result = train_workspace_dataset(records, task_type=task_type, architecture=scope, model_names=model_names, workspace_id=str(claimed["workspace_id"]), owner_id=str(claimed["user_id"]), artifact_root=os.environ.get("QSARIFY_MODEL_ARTIFACT_ROOT", str(Path(__file__).resolve().parents[1] / "models")))
                result_groups.append((None, records, result, artifact_run_id))
                continue
            grouped: dict[str, list[Mapping[str, Any]]] = {}
            for record in records:
                grouped.setdefault(str(record.get("workspace_target_id") or record.get("target_identity") or ""), []).append(record)
            for index, (target_id, target_records) in enumerate(grouped.items(), start=1):
                _check_cancel(store, claimed)
                result = train_workspace_dataset(target_records, task_type=task_type, architecture=scope, model_names=model_names, workspace_id=str(claimed["workspace_id"]), owner_id=str(claimed["user_id"]), artifact_root=os.environ.get("QSARIFY_MODEL_ARTIFACT_ROOT", str(Path(__file__).resolve().parents[1] / "models")))
                result_groups.append((target_id, target_records, result, artifact_run_id))
                claimed = _transition(store, claimed, "training", progress_percent=min(70, 20 + int(index / len(grouped) * 50)))
        claimed = _transition(store, claimed, "evaluating", progress_percent=80)
        _check_cancel(store, claimed)
        artifact_rows: list[dict[str, Any]] = []
        summaries: list[dict[str, Any]] = []
        for target_id, _target_records, result, artifact_run_id in result_groups:
            expected_scope = "separate_models" if target_id else "pooled_multitarget"
            if (result.get("architecture") != expected_scope or result.get("task_type") != task_type
                    or not result.get("candidates") or not set(result["candidates"]).issubset(model_names)):
                raise ValueError("Training returned no valid candidates for this scope")
            safe = _safe_result(result)
            summaries.append({"workspace_target_id": target_id, **safe})
            for model_family, candidate in (result.get("candidates") or {}).items():
                if not candidate.get("artifact_path"):
                    raise ValueError("Training returned an incomplete candidate")
                artifact_id = str(uuid.uuid4())
                safe["candidates"][model_family]["artifact_id"] = artifact_id
                artifact_rows.append({
                    "id": artifact_id,
                    "workspace_id": claimed["workspace_id"],
                    "dataset_id": (claimed.get("dataset_ids") or [None])[0],
                    "training_dataset_ids": claimed.get("dataset_ids") or [],
                    "workspace_target_id": target_id,
                    "training_run_id": artifact_run_id,
                    "user_id": claimed["user_id"],
                    "task_type": result["task_type"],
                    "architecture": result["architecture"],
                    "model_family": model_family,
                    "status": "ready_for_review",
                    "metrics": candidate.get("metrics") or {},
                    "applicability_domain": candidate.get("ad") or {},
                    "model_card": {
                        "task_type": result["task_type"], "architecture": result["architecture"],
                        "feature_schema": result.get("feature_schema") or {},
                        "train_records": result.get("train_records"), "test_records": result.get("test_records"),
                        "scaffold_count": result.get("scaffold_count"), "best_model": result.get("best_model"),
                        "training_run_id": run_id, "attempt_count": claimed["attempt_count"], "training_dataset_ids": claimed.get("dataset_ids") or [],
                        **({"selection": {**result["selection"], **candidate["selection"]}}
                           if candidate.get("selection") and result.get("selection") else {}),
                    },
                    "target_vocabulary": result.get("target_vocabulary") or [],
                    "artifact_path": candidate.get("artifact_path") or "",
                    "checksum_sha256": candidate.get("artifact_sha256"),
                    "artifact_size_bytes": candidate.get("artifact_size_bytes"),
                    "manifest": candidate.get("manifest") or {},
                    "storage_key": f"users/{claimed['user_id']}/studies/{claimed['workspace_id']}/models/{Path(str(candidate.get('artifact_path') or '')).name}",
                    "training_config_hash": claimed.get("confirmed_config_hash"),
                })
        _check_cancel(store, claimed)
        artifact_ids = [row["id"] for row in artifact_rows]
        saved = store.request("POST", "ti_model_artifacts", payload=artifact_rows) or []
        if (not artifact_ids or len(saved) != len(artifact_ids)
                or {row.get("id") for row in saved} != set(artifact_ids) or len(set(artifact_ids)) != len(artifact_ids)):
            raise ValueError("Could not verify all stored candidate IDs")
        by_id = {row["id"]: row for row in saved}
        for row in artifact_rows:
            saved_row = by_id[row["id"]]
            if any(key not in saved_row or saved_row[key] != row[key] for key in (
                "workspace_id", "user_id", "training_run_id", "workspace_target_id", "architecture",
                "task_type", "model_family", "status", "artifact_path", "model_card",
            )):
                raise ValueError("Stored candidate does not match the training scope")
        summary = {"architecture": architecture, "task_type": task_type, "attempt_count": claimed["attempt_count"],
                   "target_identities": identities, "groups": summaries, **audit_summary}
        for child in children:
            _check_cancel(store, claimed)
            _transition(store, child, "completed", publishing=True, progress_percent=100, completed_at=_now(), last_error=None)
        # A completed child is provisional until the root publishes. Check both
        # persisted scopes again after the last child write.
        for child in children:
            live_child = _run(store, child["id"])
            if (not live_child or live_child.get("id") != child["id"] or not _child_matches(live_child, claimed)
                    or live_child.get("status") != "completed" or live_child.get("cancel_requested") is not False):
                raise ValueError("Completed training scope could not be verified")
        _check_cancel(store, claimed)
        published = _transition(store, claimed, "ready_for_review", publishing=True, progress_percent=100,
                                completed_at=_now(), result_summary=summary, artifact_ids=artifact_ids, last_error=None)
        if published.get("artifact_ids") != artifact_ids:
            raise ValueError("Could not verify published candidate IDs")
        return published
    except Exception as exc:
        live = _finish_unsuccessful(store, claimed, children, exc, audit_summary)
        if live and not _same_attempt(live, claimed):
            return {"id": run_id, "attempt_count": claimed["attempt_count"], "status": "skipped"}
        if live and live["status"] != "failed":
            return live
        raise


def start_training_run(run_id: str, *, expected_attempt: int | None = None) -> dict[str, Any]:
    if expected_attempt is None:
        row = _run(SupabaseWorkerStore(), run_id)
        if not row or row.get("status") != "queued" or row.get("cancel_requested") or row.get("parent_run_id"):
            raise ValueError("Training run is not queued")
        expected_attempt = row["attempt_count"]
    key = (run_id, expected_attempt)
    with _active_lock:
        if key in _active_runs:
            return {"id": run_id, "status": "training", "already_running": True}
        _active_runs.add(key)

    def runner() -> None:
        try:
            process_training_run(run_id, expected_attempt=expected_attempt)
        except Exception:
            pass
        finally:
            with _active_lock:
                _active_runs.discard(key)

    threading.Thread(target=runner, name=f"qsarify-training-{run_id[:8]}", daemon=True).start()
    return {"id": run_id, "status": "queued", "started": True}


def process_pending_training_runs(limit: int = 5, store: SupabaseWorkerStore | None = None) -> list[dict[str, Any]]:
    store = store or SupabaseWorkerStore()
    rows = store.request("GET", "ti_training_runs", params={"status": "eq.queued", "execution_scope": "in.(single,parent)", "order": "queued_at.asc", "limit": str(min(max(limit, 1), 20))}) or []
    results = []
    for row in rows:
        try:
            results.append(process_training_run(str(row["id"]), store=store, expected_attempt=row["attempt_count"]))
        except Exception as exc:
            results.append({"id": row.get("id"), "status": "failed", "error": str(exc)})
    return results
