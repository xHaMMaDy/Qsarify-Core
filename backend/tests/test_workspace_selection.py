"""Workspace comparisons reuse the ranking partition even when fitting is unchanged."""

import hashlib
import io
import json
import uuid
import zipfile
from pathlib import Path

import joblib
import numpy as np
import pytest
from flask import request

import app as qsarify_app
from services import workspace_training as training
from services.workspace_training_jobs import _safe_result, process_training_run
from test_workspace_public_artifacts import FakeStore
from test_workspace_training_jobs import BothTrainingStore


SMILES = "Cc1ccccc1 Oc1ccccc1 CC1CCCCC1 OC1CCCCC1 Cc1ccncc1 Oc1ccncc1 CC1CCCC1 OC1CCCC1 Cc1ccoc1 Oc1ccoc1".split()
SVM = "support_vector_machine"


def _rows():
    return [
        {"smiles": value, "target_identity": "A", "bioactivity_class": ["Active", "Inactive"][i % 2],
         "pIC50": 7.0 - i % 2}
        for i, value in enumerate(SMILES)
    ]


def _train(tmp_path, rows, task, names, pooled=False):
    return training.train_workspace_dataset(
        rows, task_type=task, model_names=names, workspace_id=str(uuid.uuid4()), artifact_root=str(tmp_path),
        architecture="pooled_multitarget" if pooled else "separate_models",
    )


def _check_selection(selection, criterion, count):
    assert selection["role"] == "exploratory_model_selection"
    assert selection["criterion"] == criterion
    assert selection["direction"] == "maximize"
    assert selection["independent_evaluation"] is False
    assert "cannot independently estimate" in selection["limitation"]
    assert "does not approve or deploy" in selection["limitation"]
    assert selection["partition"] == {
        "code": "test", "schema_version": training.SCAFFOLD_SPLIT_VERSION,
        "method": "GroupShuffleSplit", "grouping": "RDKit Bemis-Murcko",
        "seed": 13, "comparison_records": count,
    }


@pytest.mark.parametrize("pooled", [False, True])
@pytest.mark.parametrize("task", ["classification", "regression"])
def test_changing_only_comparison_responses_changes_selection(tmp_path, monkeypatch, pooled, task):
    classification = task == "classification"
    names = ["logistic_regression" if classification else "linear_regression", SVM]
    criterion = "mcc" if classification else "r2"
    rows = _rows()
    if pooled:
        comparison = [2, 3]
        for i in comparison:
            rows[i]["target_identity"] = "B"
        X, labels, groups, *_ = training._features(rows, pooled=True, task_type=task)
        y = np.asarray(labels)
    else:
        comparison = [4, 5, 6, 7]
        X = np.zeros((20, 2054), dtype=np.float32)
        X[:, -1] = np.tile([-2, -1, 1, 2], 5)
        X[comparison, -1] = [-100, -1, 1, 100]
        y = np.tile([0, 0, 1, 1], 5) if classification else X[:, -1].astype(float)
        groups = np.repeat(range(5), 4)

        def features(*args, eligible_rows, **kwargs):
            eligible_rows.extend({"record_index": i, "curated_smiles": "C", "workspace_target_id": None}
                                 for i in range(len(y)))
            return X, y.tolist(), groups, np.repeat("A", len(y)), []

        monkeypatch.setattr(training, "_features", features)

    fitted = [i for i in range(len(y)) if i not in comparison]
    assert set(groups[comparison]).isdisjoint(groups[fitted])

    def trial():
        result = _train(tmp_path, rows, task, names, pooled)
        _check_selection(result["selection"], criterion, len(comparison))
        predictions = []
        for name in names:
            candidate = result["candidates"][name]
            _check_selection(candidate["selection"], criterion, len(comparison))
            manifest = json.loads(Path(candidate["manifest_path"]).read_bytes())
            assert manifest["selection"] == candidate["selection"] == candidate["manifest"]["selection"]
            for part, indices in [("test", comparison), ("fitted", fitted)]:
                assert [r["record_index"] for r in manifest["split_assignments"] if r["partition"] == part] == indices
            estimator = joblib.load(candidate["artifact_path"])
            if name == names[0]:
                assert estimator[0].n_samples_seen_ == len(fitted)
            inputs = training.sparse.csr_matrix(X[comparison]) if name == "linear_regression" else X[comparison]
            pred = estimator.predict(inputs)
            metric = training.matthews_corrcoef if classification else training.r2_score
            assert candidate["selection_score"] == candidate["metrics"][criterion] == metric(y[comparison], pred)
            predictions.append(pred)
            if classification:
                predictions.append(estimator.predict_proba(inputs))
        return result["best_model"], predictions

    original = y.copy()
    before, first = trial()
    y[comparison] = 1 - y[comparison] if pooled and classification else first[2 if classification else 1]
    if pooled:
        for i in comparison:
            if classification:
                rows[i]["bioactivity_class"] = ["Inactive", "Active"][int(y[i])]
            else:
                rows[i]["pIC50"] = float(y[i])
        updated = training._features(rows, pooled=True, task_type=task)
        for a, b in zip((X, y, groups), updated[:3], strict=True):
            np.testing.assert_array_equal(a, b)
    np.testing.assert_array_equal(y[fitted], original[fitted])
    assert not np.array_equal(y[comparison], original[comparison])
    after, second = trial()
    assert [before, after] == names
    for a, b in zip(first, second, strict=True):
        np.testing.assert_array_equal(a, b)


@pytest.mark.parametrize("task,first", [("classification", "logistic_regression"), ("regression", "linear_regression")])
def test_first_requested_breaks_finite_ties_and_nonfinite_scores_cannot_win(tmp_path, monkeypatch, task, first):
    criterion, metric = ("mcc", "matthews_corrcoef") if task == "classification" else ("r2", "r2_score")
    for names in ([first, SVM], [SVM, first]):
        monkeypatch.setattr(training, metric, lambda *_: 0.0)
        result = _train(tmp_path, _rows(), task, [*names, first])
        assert result["best_model"] == names[0]
        assert result["selection"]["tied_best_models"] == names
        assert result["selection"]["tie_break"] == "first_requested"
        assert result["candidates"][first]["selection_score"] == 0.0
    for scores in ([np.inf, -0.25], [np.nan, -np.inf]):
        values = iter(scores)
        monkeypatch.setattr(training, metric, lambda *_: next(values))
        result = _train(tmp_path, _rows(), task, [first, SVM])
        assert result["best_model"] == (SVM if np.isfinite(scores[1]) else None)
        assert result["selection"]["tied_best_models"] == []
        candidate = result["candidates"][first]
        assert candidate["metrics"][criterion] is candidate["selection_score"] is None
        assert "nonfinite" in candidate["selection"]["unavailable_reason"]
        json.dumps(result, allow_nan=False)


@pytest.mark.parametrize("singleton", [False, True])
def test_undefined_r2_is_unavailable_without_a_winner(tmp_path, singleton):
    rows = _rows()
    if singleton:
        del rows[3]
    else:
        rows[3]["pIC50"] = rows[2]["pIC50"]
    result = _train(tmp_path, rows, "regression", ["linear_regression", SVM])
    assert result["best_model"] is None
    assert result["selection"]["tied_best_models"] == []
    assert ("at least two" if singleton else "constant") in result["selection"]["unavailable_reason"]
    for candidate in result["candidates"].values():
        assert candidate["metrics"]["r2"] is candidate["selection_score"] is None
        assert candidate["manifest"]["selection"]["unavailable_reason"] == result["selection"]["unavailable_reason"]
        assert np.isfinite(candidate["metrics"]["mae"])


@pytest.mark.parametrize("task,criterion", [("classification", "mcc"), ("regression", "r2")])
def test_durable_selection_per_group_and_registered_artifact(monkeypatch, tmp_path, task, criterion):
    monkeypatch.setenv("QSARIFY_MODEL_ARTIFACT_ROOT", str(tmp_path))
    store = BothTrainingStore()
    store.run.update(task_type=task, model_names=[SVM])
    datasets = store.get_training_datasets_for_run(store.run["dataset_ids"], "", "")
    for dataset in datasets:
        dataset["curated_records"] = _rows()
    monkeypatch.setattr(store, "get_training_datasets_for_run", lambda *_: datasets)
    run = process_training_run(store.run["id"], store=store)
    assert run["status"] == "ready_for_review"
    assert len(run["artifact_ids"]) == len(store.artifacts) == 3
    groups = run["result_summary"]["groups"]
    assert len(groups) == 3
    assert "best_model" not in run["result_summary"]
    for group, artifact in zip(groups, store.artifacts, strict=True):
        assert group["workspace_target_id"] == artifact["workspace_target_id"]
        assert artifact["training_run_id"] == next(c["id"] for c in store.children if c["architecture"] == group["architecture"])
        assert artifact["status"] == "ready_for_review"
        candidate = group["candidates"][SVM]
        card = artifact["model_card"]
        assert card["best_model"] == group["best_model"] == SVM
        assert candidate["selection_score"] == artifact["metrics"][criterion]
        assert card["selection"] == group["selection"]
        assert candidate["selection"] == artifact["manifest"]["selection"]
        for source in (card, candidate, group):
            _check_selection(source["selection"], criterion, group["test_records"])
        contents = Path(artifact["artifact_path"] + ".manifest.json").read_bytes()
        assert hashlib.sha256(contents).hexdigest() == artifact["manifest"]["manifest_sha256"]
        assert json.loads(contents)["selection"] == candidate["selection"]
        assert training.load_workspace_fitted_references(Path(artifact["artifact_path"]), artifact).fingerprints
        for key in ("fitted_reference_rows", "split_assignments", "artifact_path", "manifest_path"):
            assert key not in json.dumps([group, card, artifact["manifest"]])


def test_legacy_summary_remains_unattributed():
    legacy = {"best_model": SVM, "candidates": {SVM: {"selection_score": 0, "metrics": {"mcc": 0}}}}
    safe = _safe_result(legacy)
    assert "selection" not in safe and "selection" not in safe["candidates"][SVM]
    assert safe["candidates"][SVM]["selection_score"] == 0


@pytest.fixture
def isolated_download_limits():
    # The decorated download routes share a client identity with the public artifact tests.
    qsarify_app.limiter.reset()
    try:
        yield
    finally:
        qsarify_app.limiter.reset()


@pytest.mark.usefixtures("isolated_download_limits")
@pytest.mark.parametrize("kind", ["manifest", "bundle", "model"])
def test_selection_download_scope(monkeypatch, tmp_path, kind):
    candidate = _train(tmp_path, _rows(), "classification", [SVM])["candidates"][SVM]
    path = Path(candidate["artifact_path"])
    sidecar = Path(candidate["manifest_path"])
    deployment = {
        "id": str(uuid.uuid4()), "artifact_id": str(uuid.uuid4()), "user_id": "owner",
        "allow_public_download": True, "manifest": candidate["manifest"],
    }
    monkeypatch.setattr(qsarify_app, "_workspace_artifact_path", lambda _: path)
    monkeypatch.setenv("QSARIFY_PUBLIC_INTERNAL_TOKEN", "selection-fixture")
    monkeypatch.setattr(qsarify_app, "RUNTIME_DIR", tmp_path)
    monkeypatch.setattr(qsarify_app, "_workspace_store", lambda: FakeStore(deployment))

    def read(response):
        assert response.status_code == 200
        response.direct_passthrough = False
        data = response.get_data()
        response.close()
        if kind == "model":
            assert data == path.read_bytes()
            return
        if kind == "bundle":
            with zipfile.ZipFile(io.BytesIO(data)) as bundle:
                assert bundle.read(path.name) == path.read_bytes()
                data = bundle.read(sidecar.name)
        return json.loads(data)

    url = f"/api/target-intelligence/public-artifact-download?deployment_id={deployment['id']}&kind={kind}"
    with qsarify_app.app.test_request_context(url):
        assert qsarify_app.target_intelligence_public_artifact_download()[1] == 404
    with qsarify_app.app.test_request_context(url, headers={"X-QSARIFY-Public-Token": "selection-fixture"}):
        public = read(qsarify_app.target_intelligence_public_artifact_download())
        if kind != "model":
            assert public == {k: v for k, v in candidate["manifest"].items() if k != "manifest_sha256"}
            assert public["selection"] == candidate["selection"]
            assert not {"split_assignments", "fitted_reference_rows", "metrics", "selection_score"} & public.keys()

    root = {
        "id": "run", "workspace_id": "study", "user_id": "owner", "parent_run_id": None,
        "architecture": "separate_models", "execution_scope": "single", "status": "ready_for_review",
        "attempt_count": 1, "task_type": "classification", "model_names": [SVM],
        "artifact_ids": [deployment["artifact_id"]], "cancel_requested": False,
        "result_summary": {"architecture": "separate_models", "task_type": "classification", "attempt_count": 1},
    }
    artifact = {
        "id": deployment["artifact_id"], "user_id": "owner", "workspace_id": "study",
        "training_run_id": "run", "workspace_target_id": "target", "task_type": "classification",
        "architecture": "separate_models", "model_family": SVM, "status": "approved",
        "model_card": {"training_run_id": "run", "architecture": "separate_models",
                        "task_type": "classification", "attempt_count": 1},
        "artifact_path": str(path), "storage_key": "fixture.joblib",
    }

    class PrivateStore:
        def request(self, method, table, *, params):
            assert method == "GET"
            if table == "ti_model_artifacts":
                assert params["workspace_id"] == "eq.study"
                if params.get("user_id") not in (None, "eq.owner"):
                    return []
                return [artifact]
            assert table == "ti_training_runs" and params["id"] == "eq.run"
            return [root]

    monkeypatch.setattr(qsarify_app, "_workspace_store", PrivateStore)
    url = f"/api/target-intelligence/artifact-download?workspace_id=study&artifact_id={deployment['artifact_id']}&kind={kind}"
    for user, headers in [("other", {}), ("owner", {}), ("admin", {"X-QSARIFY-Admin-Authorized": "selection-fixture"})]:
        with qsarify_app.app.test_request_context(url, headers=headers):
            request.user = {"sub": user}
            response = qsarify_app.target_intelligence_artifact_download()
            if user == "other":
                assert response[1] == 404
            else:
                private = read(response)
                if kind != "model":
                    assert private == json.loads(sidecar.read_bytes())
                    assert private["split_assignments"] and private["fitted_reference_rows"]
