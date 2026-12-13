import io
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

import numpy as np

import pytest

from services import curation, workspace_prediction, workspace_training
from services.workspace_prediction import predict_workspace_deployment
from services.workspace_training import train_workspace_dataset


def _records():
    smiles = ["CCO", "CCN", "CCC", "CCCl", "CCBr", "C1CCCCC1", "c1ccccc1", "COC", "CNC", "CC(=O)O"]
    return [
        {
            "smiles": value,
            "bioactivity_class": "Active" if index % 2 else "Inactive",
            "scaffold": f"scaffold-{index}",
            "target_identity": "P12345",
        }
        for index, value in enumerate(smiles)
    ]


def test_deployed_classification_supports_single_and_invalid_bulk_rows():
    with tempfile.TemporaryDirectory() as folder:
        trained = train_workspace_dataset(
            _records(),
            task_type="classification",
            architecture="separate_models",
            model_names=["random_forest"],
            workspace_id="00000000-0000-0000-0000-000000000001",
            artifact_root=folder,
        )
        candidate = trained["candidates"]["random_forest"]
        artifact = {
            "artifact_path": candidate["artifact_path"],
            "task_type": trained["task_type"],
            "architecture": trained["architecture"],
            "target_vocabulary": trained["target_vocabulary"],
            "model_card": {"feature_schema": trained["feature_schema"]},
        }
        results = predict_workspace_deployment(
            artifact=artifact,
            training_records=_records(),
            smiles_list=["CCO", "not-a-smiles"],
            target_identity=None,
        )
    assert results[0]["task_type"] == "classification"
    assert results[0]["prediction"] in {"Active", "Inactive"}
    assert results[0]["applicability_domain"]["status"] in {"IN_DOMAIN", "BORDERLINE", "OUT_OF_DOMAIN"}
    assert results[1]["error"] == "Invalid SMILES string"


def test_pooled_prediction_rejects_unknown_target_identity():
    with tempfile.TemporaryDirectory() as folder:
        records = [{**row, "pIC50": 5.0 + index / 10, "target_identity": "P12345" if index % 2 else "P54321"} for index, row in enumerate(_records())]
        trained = train_workspace_dataset(
            records,
            task_type="regression",
            architecture="pooled_multitarget",
            model_names=["linear_regression"],
            workspace_id="00000000-0000-0000-0000-000000000002",
            artifact_root=folder,
        )
        candidate = trained["candidates"]["linear_regression"]
        artifact = {
            "artifact_path": candidate["artifact_path"],
            "task_type": trained["task_type"],
            "architecture": trained["architecture"],
            "target_vocabulary": trained["target_vocabulary"],
            "model_card": {"feature_schema": trained["feature_schema"]},
        }
        with pytest.raises(ValueError, match="Unknown target identity"):
            predict_workspace_deployment(
                artifact=artifact,
                training_records=records,
                smiles_list=["CCO"],
                target_identity="P99999",
            )


def test_remote_transport_predicts_with_only_four_worker_files(monkeypatch, tmp_path):
    trained = train_workspace_dataset(
        _records(), task_type="classification", architecture="separate_models",
        model_names=["random_forest"], workspace_id="00000000-0000-0000-0000-000000000001",
        artifact_root=str(tmp_path),
    )
    candidate = trained["candidates"]["random_forest"]
    artifact = {
        "artifact_path": candidate["artifact_path"], "checksum_sha256": candidate["artifact_sha256"],
        "task_type": trained["task_type"], "architecture": trained["architecture"],
        "model_card": {"feature_schema": trained["feature_schema"]},
    }
    services = tmp_path / "services"
    services.mkdir()
    source = Path(workspace_training.__file__).parent
    for module in ("applicability_domain", "workspace_training", "isolated_model_worker", "isolated_model_worker_server"):
        shutil.copyfile(source / f"{module}.py", services / f"{module}.py")

    def mocked_urlopen(request, *, timeout):
        assert request.full_url == "https://worker.invalid/v1/execute"
        payload = json.loads(request.data)
        assert payload["smiles"] == ["CCN", "CCN"]
        worker = subprocess.run(
            [sys.executable, "-m", "services.isolated_model_worker"], cwd=tmp_path,
            input=request.data, capture_output=True, check=True, timeout=timeout,
        )
        return io.BytesIO(worker.stdout)

    monkeypatch.setenv("QSARIFY_MODEL_ARTIFACT_ROOT", str(tmp_path))
    monkeypatch.setenv("QSARIFY_MODEL_WORKER_URL", "https://worker.invalid")
    monkeypatch.setenv("QSARIFY_MODEL_WORKER_TOKEN", "synthetic-worker-token")
    monkeypatch.delenv("PYTHONPATH", raising=False)
    monkeypatch.setattr(workspace_prediction.urllib.request, "urlopen", mocked_urlopen)
    results = predict_workspace_deployment(
        artifact=artifact, training_records=[],
        smiles_list=["CC[NH3+].[Cl-]", "[Na+]", "CCN"], target_identity="P12345",
    )
    assert results[0]["prediction_value"] == results[2]["prediction_value"]
    assert results[1]["error"] == "Structure excluded by chemical curation"


@pytest.mark.parametrize("corruption", ["short", "wrong_index", "wrong_smiles", "wrong_target", "error", "bad_score"])
def test_worker_rejects_incoherent_prediction_rows(monkeypatch, corruption):
    row = {"index": 0, "smiles": "CCN", "target_identity": "A", "task_type": "regression",
           "prediction": 5.0, "prediction_value": 5.0}
    if corruption == "short":
        results = []
    else:
        row.update({
            "wrong_index": {"index": 1}, "wrong_smiles": {"smiles": "CCO"},
            "wrong_target": {"target_identity": "B"}, "error": {"error": "failed"},
            "bad_score": {"prediction_value": float("nan")},
        }[corruption])
        results = [row]
    monkeypatch.setattr(workspace_prediction, "_run_worker", lambda payload: {"results": results})
    with pytest.raises(RuntimeError, match="incoherent prediction"):
        predict_workspace_deployment(
            artifact={"task_type": "regression"}, training_records=[],
            smiles_list=["", "CC[NH3+].[Cl-]"], target_identity="A",
        )


def _predict_mocked_worker_row(monkeypatch, task_type, **scores):
    row = {"index": 0, "smiles": "CCN", "target_identity": "A", "task_type": task_type, **scores}
    monkeypatch.setattr(workspace_prediction, "_run_worker", lambda payload: {"results": [row]})
    return predict_workspace_deployment(
        artifact={"task_type": task_type}, training_records=[],
        smiles_list=["CC[NH3+].[Cl-]"], target_identity="A",
    )[0]


@pytest.mark.parametrize("label,value", [
    ("Active", 0), ("Inactive", 1), ("Unknown", 0), ("Inactive", 2),
    ("Active", 0.5), ("Active", True), ("Inactive", False),
])
def test_worker_rejects_incoherent_classification_scores(monkeypatch, label, value):
    with pytest.raises(RuntimeError, match="incoherent prediction row"):
        _predict_mocked_worker_row(monkeypatch, "classification", prediction=label, prediction_value=value)


@pytest.mark.parametrize("field", ["probability_active", "confidence"])
@pytest.mark.parametrize("value", [-0.1, 1.1, float("nan"), float("inf"), -float("inf"), True, False, "0.5"])
def test_worker_rejects_invalid_optional_scores(monkeypatch, field, value):
    with pytest.raises(RuntimeError, match="incoherent prediction row"):
        _predict_mocked_worker_row(monkeypatch, "classification", prediction="Active", prediction_value=1, **{field: value})


@pytest.mark.parametrize("field", ["prediction", "prediction_value"])
@pytest.mark.parametrize("value", [
    2.0, float("nan"), float("inf"), -float("inf"), True, "1", None,
    pytest.param(10**400, id="oversized-integer"),
])
def test_worker_rejects_incoherent_regression_scores(monkeypatch, field, value):
    scores = {"prediction": 1, "prediction_value": 1}
    scores[field] = value
    with pytest.raises(RuntimeError, match="incoherent prediction row"):
        _predict_mocked_worker_row(monkeypatch, "regression", **scores)


@pytest.mark.parametrize("task_type,scores", [
    ("classification", {"prediction": "Active", "prediction_value": 1}),
    ("classification", {"prediction": "Inactive", "prediction_value": 0.0, "probability_active": None, "confidence": None}),
    ("classification", {"prediction": "Inactive", "prediction_value": 0, "probability_active": 0.0, "confidence": 1.0}),
    ("classification", {"prediction": "Active", "prediction_value": 1, "probability_active": 1.0, "confidence": 0.0}),
    ("regression", {"prediction": -2, "prediction_value": -2.0, "confidence": None}),
])
def test_worker_accepts_coherent_scores(monkeypatch, task_type, scores):
    result = _predict_mocked_worker_row(monkeypatch, task_type, **scores)
    assert {field: result[field] for field in scores} == scores
    for field in ("probability_active", "confidence"):
        assert (field in result) == (field in scores)


@pytest.mark.parametrize("pooled", [False, True])
def test_raw_training_and_feature_helper_use_parent_policy(monkeypatch, pooled):
    salt, parent = "CC[NH3+].[Cl-]", "CCN"
    excluded = "C[Si](C)(C)C"
    rows = [
        {**_records()[0], "smiles": salt},
        {**_records()[1], "smiles": excluded},
        {**_records()[0], "smiles": salt, "curated_smiles": parent},
        {**_records()[0], "curated_smiles": salt},
        {**_records()[0], "curated_smiles": excluded},
    ]
    original_curate = curation.curate_smiles
    calls = []

    def observe(smiles):
        calls.append(smiles)
        return original_curate(smiles)

    monkeypatch.setattr(curation, "curate_smiles", observe)
    fitted, _, _, _, _ = workspace_training._features(rows, pooled=pooled, task_type="classification")
    assert calls == [salt, excluded]
    built, errors = workspace_training.build_workspace_prediction_features(
        [salt, parent, "", excluded, "garbage"], pooled=pooled,
        target_identity="P12345", target_vocabulary=["P12345"],
    )
    np.testing.assert_array_equal(fitted, built)
    np.testing.assert_array_equal(built[0], built[1])
    assert [row["index"] for row in errors] == [2, 3, 4]
