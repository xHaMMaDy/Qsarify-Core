"""Durable Target Modeling Workspace training jobs.

The web endpoint only claims/starts a job. The actual worker persists every
stage in Supabase so a retry or a separate worker process can recover without
trusting browser state.
"""

from __future__ import annotations

import threading
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Mapping

from .activity_curation import LEGACY_ALIAS_COUNT, activity_measurements, endpoint_identity, has_activity, normalize_activity_records
from .dataset_curation import curate_normalized_dataset, regression_response_rows
from .target_intelligence_jobs import SupabaseWorkerStore
from .workspace_training import MODEL_NAMES, train_workspace_dataset, validate_workspace_source_scaffolds


class TrainingCancelled(Exception):
    """Raised when the durable run receives a cancellation request."""


_active_runs: set[str] = set()
_active_lock = threading.Lock()


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _run(store: SupabaseWorkerStore, run_id: str) -> dict[str, Any] | None:
    rows = store.request("GET", "ti_training_runs", params={"id": f"eq.{run_id}", "limit": "1"}) or []
    return rows[0] if rows else None


def _update(store: SupabaseWorkerStore, run_id: str, payload: Mapping[str, Any]) -> None:
    store.request("PATCH", "ti_training_runs", params={"id": f"eq.{run_id}"}, payload=dict(payload))


def _set_child_status(store: SupabaseWorkerStore, child_id: str, status: str, **extra: Any) -> None:
    _update(store, child_id, {"status": status, "progress_stage": status, **extra})


def _check_cancel(store: SupabaseWorkerStore, run_id: str) -> None:
    run = _run(store, run_id)
    if not run:
        raise ValueError("Training run not found")
    if bool(run.get("cancel_requested")) or run.get("status") in {"cancelling", "cancelled"}:
        _update(store, run_id, {"status": "cancelled", "progress_stage": "cancelled", "completed_at": _now(), "last_error": "Cancelled by user"})
        raise TrainingCancelled()
    expires_at = run.get("expires_at")
    if expires_at:
        try:
            if datetime.fromisoformat(str(expires_at).replace("Z", "+00:00")) < datetime.now(timezone.utc):
                _update(store, run_id, {"status": "expired", "progress_stage": "expired", "completed_at": _now(), "last_error": "Training run expired"})
                raise TrainingCancelled()
        except ValueError:
            pass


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


def _claim(store: SupabaseWorkerStore, run_id: str) -> dict[str, Any] | None:
    rows = store.request("PATCH", "ti_training_runs", params={"id": f"eq.{run_id}", "status": "eq.queued", "cancel_requested": "eq.false"}, payload={"status": "validating", "progress_stage": "validating", "progress_percent": 5, "started_at": _now()}) or []
    return rows[0] if rows else None


def process_training_run(run_id: str, store: SupabaseWorkerStore | None = None) -> dict[str, Any]:
    store = store or SupabaseWorkerStore()
    current = _run(store, run_id)
    if not current:
        raise ValueError("Training run not found")
    if current.get("status") == "completed":
        return current
    if current.get("execution_scope") in {"separate_child", "pooled_child"}:
        return current
    children = []
    if current.get("architecture") == "both":
        children = store.request("GET", "ti_training_runs", params={"parent_run_id": f"eq.{run_id}", "order": "created_at.asc"}) or []
        if {row.get("execution_scope") for row in children} != {"separate_child", "pooled_child"}:
            return current
    claimed = _claim(store, run_id)
    if not claimed:
        return _run(store, run_id) or {"id": run_id, "status": "skipped"}
    audit_summary = {}
    try:
        _check_cancel(store, run_id)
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
        _update(store, run_id, {"status": "training", "progress_stage": "training", "progress_percent": 20})
        _check_cancel(store, run_id)
        result_groups: list[tuple[str | None, list[Mapping[str, Any]], dict[str, Any], str]] = []
        scopes: list[tuple[str, str]] = [(architecture, run_id)]
        if architecture == "both":
            child_by_scope = {str(row["execution_scope"]): str(row["id"]) for row in children}
            scopes = [("separate_models", child_by_scope["separate_child"]), ("pooled_multitarget", child_by_scope["pooled_child"])]
            for child_id in child_by_scope.values():
                _set_child_status(store, child_id, "training", progress_percent=20, started_at=_now())
        for scope, artifact_run_id in scopes:
            if scope == "pooled_multitarget":
                result = train_workspace_dataset(records, task_type=task_type, architecture=scope, model_names=model_names, workspace_id=str(claimed["workspace_id"]), owner_id=str(claimed["user_id"]), artifact_root=os.environ.get("QSARIFY_MODEL_ARTIFACT_ROOT", str(Path(__file__).resolve().parents[1] / "models")))
                result_groups.append((None, records, result, artifact_run_id))
                continue
            grouped: dict[str, list[Mapping[str, Any]]] = {}
            for record in records:
                grouped.setdefault(str(record.get("workspace_target_id") or record.get("target_identity") or ""), []).append(record)
            for index, (target_id, target_records) in enumerate(grouped.items(), start=1):
                _check_cancel(store, run_id)
                result = train_workspace_dataset(target_records, task_type=task_type, architecture=scope, model_names=model_names, workspace_id=str(claimed["workspace_id"]), owner_id=str(claimed["user_id"]), artifact_root=os.environ.get("QSARIFY_MODEL_ARTIFACT_ROOT", str(Path(__file__).resolve().parents[1] / "models")))
                result_groups.append((target_id, target_records, result, artifact_run_id))
                _update(store, run_id, {"progress_stage": "training", "progress_percent": min(70, 20 + int(index / max(len(grouped), 1) * 50))})
        _update(store, run_id, {"status": "evaluating", "progress_stage": "evaluating", "progress_percent": 80})
        _check_cancel(store, run_id)
        artifact_rows: list[dict[str, Any]] = []
        summaries: list[dict[str, Any]] = []
        for target_id, _target_records, result, artifact_run_id in result_groups:
            safe = _safe_result(result)
            summaries.append({"workspace_target_id": target_id, **safe})
            for model_family, candidate in (result.get("candidates") or {}).items():
                artifact_rows.append({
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
                        "training_run_id": run_id, "training_dataset_ids": claimed.get("dataset_ids") or [],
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
        saved = store.request("POST", "ti_model_artifacts", payload=artifact_rows) or []
        artifact_ids = [row.get("id") for row in saved if row.get("id")]
        summary = {"architecture": architecture, "task_type": task_type, "target_identities": identities, "groups": summaries, **audit_summary}
        if architecture == "both":
            for child in children:
                _set_child_status(store, str(child["id"]), "completed", progress_percent=100, completed_at=_now(), last_error=None)
        _update(store, run_id, {"status": "ready_for_review", "progress_stage": "ready_for_review", "progress_percent": 100, "completed_at": _now(), "result_summary": summary, "artifact_ids": artifact_ids, "last_error": None})
        return _run(store, run_id) or {"id": run_id, "status": "completed", "artifact_ids": artifact_ids}
    except TrainingCancelled:
        return _run(store, run_id) or {"id": run_id, "status": "cancelled"}
    except Exception as exc:
        failure = {"status": "failed", "progress_stage": "failed", "progress_percent": 100, "completed_at": _now(), "last_error": str(exc)[:500], "warnings": [{"code": "training_failure", "message": str(exc)[:500]}]}
        if audit_summary:
            failure["result_summary"] = audit_summary
        _update(store, run_id, failure)
        raise


def start_training_run(run_id: str) -> dict[str, Any]:
    with _active_lock:
        if run_id in _active_runs:
            return {"id": run_id, "status": "training", "already_running": True}
        _active_runs.add(run_id)

    def runner() -> None:
        try:
            process_training_run(run_id)
        except Exception:
            pass
        finally:
            with _active_lock:
                _active_runs.discard(run_id)

    threading.Thread(target=runner, name=f"qsarify-training-{run_id[:8]}", daemon=True).start()
    return {"id": run_id, "status": "queued", "started": True}


def process_pending_training_runs(limit: int = 5, store: SupabaseWorkerStore | None = None) -> list[dict[str, Any]]:
    store = store or SupabaseWorkerStore()
    rows = store.request("GET", "ti_training_runs", params={"status": "eq.queued", "execution_scope": "in.(single,parent)", "order": "queued_at.asc", "limit": str(min(max(limit, 1), 20))}) or []
    results = []
    for row in rows:
        try:
            results.append(process_training_run(str(row["id"]), store=store))
        except Exception as exc:
            results.append({"id": row.get("id"), "status": "failed", "error": str(exc)})
    return results
