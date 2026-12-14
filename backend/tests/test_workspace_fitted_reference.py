import hashlib
import json
from pathlib import Path

import numpy as np
import pytest
from flask import request
from rdkit import Chem, rdBase
from rdkit.Chem import AllChem
from sklearn.dummy import DummyClassifier

import app as qsarify_app
from services import workspace_training
from services.workspace_training_jobs import _load_training_inputs


WORKSPACE = "00000000-0000-0000-0000-000000000001"
OWNER = "00000000-0000-0000-0000-000000000011"
PREDICT = "/api/target-intelligence/deployment-predict"


def _row(smiles, label, scaffold, target="A"):
    return {"smiles": smiles, "bioactivity_class": label, "scaffold": scaffold, "target_identity": target}


def _train(tmp_path, rows, architecture="separate_models", family="logistic_regression"):
    result = workspace_training.train_workspace_dataset(
        rows, task_type="classification", architecture=architecture, model_names=[family],
        workspace_id=WORKSPACE, owner_id=OWNER, artifact_root=str(tmp_path),
    )
    candidate = result["candidates"][family]
    path = Path(candidate["manifest_path"])
    artifact = {
        "id": "artifact", "user_id": OWNER, "workspace_id": WORKSPACE, "dataset_id": "dataset-a",
        "training_dataset_ids": ["dataset-a", "dataset-b"], "architecture": architecture,
        "task_type": result["task_type"], "model_family": family, "target_vocabulary": result["target_vocabulary"],
        "model_card": {"feature_schema": result["feature_schema"]}, "artifact_path": candidate["artifact_path"],
        "checksum_sha256": candidate["artifact_sha256"], "manifest": candidate["manifest"],
        "storage_key": f"users/{OWNER}/studies/{WORKSPACE}/models/{Path(candidate['artifact_path']).name}",
    }
    return artifact, path, json.loads(path.read_bytes()), candidate["ad"]


class FixtureStore:
    def __init__(self, datasets=(), artifact=None, training_run=None):
        self.datasets = list(datasets)
        self.artifact = artifact
        self.training_run = training_run
        self.prediction_reads = []

    def get_training_datasets_for_run(self, dataset_ids, workspace_id, owner_id):
        return [row for row in self.datasets if row["id"] in dataset_ids]

    def request(self, method, table, *, params):
        assert method == "GET"
        if table == "ti_workspace_targets":
            return [{"id": name, "target_key": name} for name in ("A", "B")]
        self.prediction_reads.append(table)
        if table == "ti_model_deployments":
            return [{"id": "deployment", "artifact_id": "artifact", "target_vocabulary": ["stale"]}]
        if table == "ti_model_artifacts":
            assert params["workspace_id"] == f"eq.{WORKSPACE}"
            return [self.artifact]
        if table == "ti_training_runs" and self.training_run is not None:
            assert params["id"] == f"eq.{self.training_run['id']}"
            return [self.training_run.copy()]
        if table == "ti_training_datasets":
            return self.datasets[:1]
        raise AssertionError(table)


def _call(monkeypatch, tmp_path, store, smiles, target=None):
    monkeypatch.setenv("QSARIFY_MODEL_ARTIFACT_ROOT", str(tmp_path))
    monkeypatch.setenv("QSARIFY_PORTABLE_ARTIFACTS", "1")
    monkeypatch.delenv("QSARIFY_MODEL_WORKER_URL", raising=False)
    monkeypatch.setattr(qsarify_app, "_workspace_store", lambda: store)
    with qsarify_app.app.test_request_context(PREDICT, method="POST", json={
        "deployment_id": "deployment", "workspace_id": WORKSPACE, "smiles": smiles, "target_identity": target,
    }):
        request.user = {"sub": OWNER}
        response = qsarify_app.app.make_response(qsarify_app.target_intelligence_deployment_predict())
    return response.status_code, response.get_json()


def _partition_records():
    return [
        _row("C1CCCCC1", "Active", "C1CCCCC1"), _row("CC1CCCCC1", "Inactive", "C1CCCCC1"),
        _row("c1ccccc1", "Active", "c1ccccc1"), _row("Cc1ccccc1", "Inactive", "c1ccccc1"),
    ]


def _dataset(dataset_id, target, records):
    return {
        "id": dataset_id, "workspace_target_id": target, "status": "ready_for_training",
        "records": records, "curated_records": records,
    }


def test_fitted_references_ignore_dataset_order_conflicts_and_unrelated_targets(monkeypatch, tmp_path):
    rows = _partition_records()
    store = FixtureStore([
        _dataset("dataset-a", "A", rows[:2] + [_row("CCN", "Active", "__acyclic__")]),
        _dataset("dataset-b", "A", rows[2:] + [_row("CC[NH3+].[Cl-]", "Inactive", "__acyclic__")]),
        _dataset("dataset-c", "B", [_row("C1CC1", "Active", "C1CC1")]),
    ])
    run = {"dataset_ids": [row["id"] for row in store.datasets], "workspace_id": WORKSPACE, "user_id": OWNER,
           "task_type": "classification", "architecture": "separate_models"}
    for reverse in (False, True):
        prepared, audit = _load_training_inputs(store, run)
        assert audit["conflicting_duplicate_groups"] == 1
        assert {row["curated_smiles"] for row in prepared if row["workspace_target_id"] == "A"} == {row["smiles"] for row in rows}
        artifact, _, manifest, _ = _train(tmp_path, [row for row in prepared if row["workspace_target_id"] == "A"])
        membership = manifest["fitted_reference_rows"]
        assert len(membership) == 2
        assert manifest["fitted_reference"]["target_counts"] == {"A": 2}
        assert {row["workspace_target_id"] for row in membership} == {"A"}
        from_rdkit = AllChem.GetMorganFingerprintAsBitVect(Chem.MolFromSmiles(membership[0]["curated_smiles"]), 3, nBits=2048)
        references = workspace_training.load_workspace_fitted_references(Path(artifact["artifact_path"]), artifact)
        assert references.fingerprints[0].ToBitString() == from_rdkit.ToBitString()
        row_ids = {item["row_id"] for item in membership}
        if reverse:
            assert row_ids == original_row_ids
        else:
            original_row_ids = row_ids
        store.artifact = artifact
        store.datasets.reverse()

    fitted = [row["curated_smiles"] for row in membership]
    held_out = next(row["smiles"] for row in rows if row["smiles"] not in fitted)
    queries = [fitted[0], "not-a-smiles", held_out, "CCN", "C1CC1"]
    status, body = _call(monkeypatch, tmp_path, store, queries)
    store.datasets.reverse()
    assert _call(monkeypatch, tmp_path, store, queries) == (status, body)
    assert status == 200
    assert store.prediction_reads == ["ti_model_deployments", "ti_model_artifacts"] * 2
    assert body["deployment"]["target_vocabulary"] == []
    assert body["applicability_domain"] == {"reference_scope": "target_specific", "fitted_target_counts": {"A": 2}}
    assert body["results"][0]["applicability_domain"]["max_similarity"] == 1.0
    assert body["results"][1]["error"] == "Invalid SMILES string"
    for row in body["results"][2:]:
        assert row["applicability_domain"]["max_similarity"] < 1.0
        assert row["target_identity"] == "A"
    assert _call(monkeypatch, tmp_path, store, ["C1CC1"], "B")[0] == 400


def test_fitted_reference_after_position_10000_is_scored(monkeypatch, tmp_path):
    class FixedSplit:
        def __init__(self, **kwargs):
            pass

        def split(self, X, y, *, groups):
            assert set(groups[:10001]).isdisjoint(groups[10001:])
            yield list(range(10001)), [10001, 10002]

    monkeypatch.setattr(workspace_training, "GroupShuffleSplit", FixedSplit)
    monkeypatch.setattr(workspace_training, "_models", lambda _: {"logistic_regression": DummyClassifier()})
    rows = [_row("CC", "Active", "__acyclic__"), _row("CCC", "Inactive", "__acyclic__")] * 5000
    rows += [_row("c1ccccc1", "Active", "c1ccccc1"),
             _row("C1CCCCC1", "Active", "C1CCCCC1"), _row("CC1CCCCC1", "Inactive", "C1CCCCC1")]
    with rdBase.BlockLogs():
        artifact, _, manifest, _ = _train(tmp_path, rows)
    membership = manifest["fitted_reference_rows"]
    assert membership[10000]["curated_smiles"] == "c1ccccc1"
    assert membership[10000]["record_index"] == 10000
    assert [row["partition"] for row in manifest["split_assignments"]] == ["fitted"] * 10001 + ["test"] * 2
    assert len({entry["row_id"] for entry in membership}) == 10001
    status, body = _call(monkeypatch, tmp_path, FixtureStore(artifact=artifact), ["c1ccccc1"])
    assert status == 200
    ad = body["results"][0]["applicability_domain"]
    assert ad["reference_count"] == 10001
    assert ad["max_similarity"] == 1.0


def test_pooled_counts_identify_zero_fit_and_separate_from_chemical_similarity(monkeypatch, tmp_path):
    smiles = ["Cc1ccccc1", "Oc1ccccc1", "CC1CCCCC1", "OC1CCCCC1", "Cc1ccncc1", "Oc1ccncc1",
              "CC1CCCC1", "OC1CCCC1", "Cc1ccoc1", "Oc1ccoc1"]
    rows = [_row(value, "Active" if idx % 2 else "Inactive", None,
                 "B" if idx in (2, 3) else "C" if idx in (8, 9) else "A") for idx, value in enumerate(smiles)]
    artifact, _, manifest, ad = _train(tmp_path, rows, architecture="pooled_multitarget")
    assert ad["fitted_target_counts"] == {"A": 6, "B": 0, "C": 2}
    target_c_reference = next(row["curated_smiles"] for row in manifest["fitted_reference_rows"] if row["target_identity"] == "C")
    store = FixtureStore(artifact=artifact)
    status, body = _call(monkeypatch, tmp_path, store, [target_c_reference], "A")
    assert status == 200
    assert body["applicability_domain"] == {"reference_scope": "pooled", "fitted_target_counts": {"A": 6, "B": 0, "C": 2}}
    assert body["results"][0]["applicability_domain"] == {
        "max_similarity": 1.0, "status": "IN_DOMAIN", "reference_scope": "pooled", "reference_count": 8, "fitted_target_count": 6,
    }
    status, body = _call(monkeypatch, tmp_path, store, [target_c_reference], "B")
    assert status == 422
    assert body["code"] == "target_not_fitted"
    assert body["applicability_domain"]["fitted_target_counts"]["B"] == 0
    assert "results" not in body


@pytest.mark.parametrize("mutation", ["legacy", "missing_file", "schema", "changed_bytes"])
def test_missing_or_incompatible_fitted_reference_fails_closed(monkeypatch, tmp_path, mutation):
    artifact, path, manifest, _ = _train(tmp_path, _partition_records())
    if mutation == "legacy":
        artifact["manifest"] = {"schema_version": "workspace-model-v2"}
    elif mutation == "missing_file":
        path.unlink()
    elif mutation == "schema":
        manifest["feature_schema"]["descriptor_names"].reverse()
        contents = json.dumps(manifest).encode()
        path.write_bytes(contents)
        artifact["manifest"]["manifest_sha256"] = hashlib.sha256(contents).hexdigest()
    elif mutation == "changed_bytes":
        path.write_bytes(path.read_bytes() + b" ")

    def unexpected_worker(**kwargs):
        pytest.fail("Incompatible fitted references reached the prediction worker")

    monkeypatch.setattr(qsarify_app, "predict_workspace_deployment", unexpected_worker)
    store = FixtureStore([_dataset("dataset-a", "A", _partition_records())], artifact)
    status, body = _call(monkeypatch, tmp_path, store, ["C1CCCCC1"])
    assert status == 409
    assert body["code"] == "fitted_reference_unavailable"
    assert "retrain and redeploy" in body["error"].lower()
    assert "results" not in body
    assert store.prediction_reads == ["ti_model_deployments", "ti_model_artifacts"]


def test_candidate_domain_distinguishes_borderline_from_out_of_domain(tmp_path):
    rows = [_row(value, "Active" if idx % 2 else "Inactive", None) for idx, value in enumerate(
        ("Cc1ccccc1", "CCOc1ccccc1", "Cc1ccncc1", "CCOc1ccncc1"),
    )]
    _, _, _, ad = _train(tmp_path, rows)
    assert ad["borderline_fraction"] == 1.0
    assert ad["out_of_domain_fraction"] == 0.0


def test_deployment_validation_requires_fitted_reference_manifest(monkeypatch, tmp_path):
    artifact, _, _, _ = _train(tmp_path, _partition_records())
    artifact.update(status="approved", training_run_id="run-a", workspace_target_id="target-a")
    artifact["model_card"].update(training_run_id="run-a", attempt_count=1)
    run = {
        "id": "run-a", "user_id": OWNER, "workspace_id": WORKSPACE, "execution_scope": "single",
        "parent_run_id": None, "attempt_count": 1, "cancel_requested": False,
        "architecture": artifact["architecture"], "task_type": artifact["task_type"],
        "model_names": [artifact["model_family"]], "dataset_ids": artifact["training_dataset_ids"],
        "status": "failed", "artifact_ids": [],
    }
    store = FixtureStore(artifact=artifact, training_run=run)
    monkeypatch.setattr(qsarify_app, "_workspace_store", lambda: store)
    monkeypatch.setenv("QSARIFY_MODEL_ARTIFACT_ROOT", str(tmp_path))
    monkeypatch.delenv("QSARIFY_MODEL_WORKER_URL", raising=False)

    def validate():
        with qsarify_app.app.test_request_context("/api/target-intelligence/deploy", method="POST", json={
            "workspace_id": WORKSPACE, "artifact_id": artifact["id"], "confirm_deployment": True,
        }):
            request.user = {"sub": OWNER}
            return qsarify_app.app.make_response(qsarify_app.target_intelligence_deploy())

    unpublished = validate()
    assert unpublished.status_code == 409
    assert unpublished.get_json()["code"] == "artifact_unpublished"

    run.update(status="ready_for_review", artifact_ids=[artifact["id"]])
    allowed = validate()
    assert allowed.status_code == 200
    assert allowed.get_json()["artifact_sha256"] == artifact["checksum_sha256"]
    artifact["manifest"] = {"schema_version": "workspace-model-v2"}
    legacy = validate()
    assert legacy.status_code == 409
    assert legacy.get_json()["code"] == "fitted_reference_unavailable"

def test_mlp_validation_only_target_is_excluded_before_prediction(monkeypatch, tmp_path):
    class FixedSplit:
        def __init__(self, **kwargs):
            pass

        def split(self, X, y, *, groups):
            assert set(groups[:20]).isdisjoint(groups[20:])
            yield np.arange(20), np.arange(20, 22)

    from sklearn.neural_network import _multilayer_perceptron

    original_split = _multilayer_perceptron.train_test_split

    def check_validation_target(*args, **kwargs):
        X_train, X_val, y_train, y_val = original_split(*args, **kwargs)
        target_b_column = workspace_training.FINGERPRINT_BITS + 1
        assert X_train[:, target_b_column].sum() == 0
        assert X_val[:, target_b_column].sum() == 1
        return X_train, X_val, y_train, y_val

    monkeypatch.setattr(_multilayer_perceptron, "train_test_split", check_validation_target)
    models = workspace_training._models

    def candidates(task_type):
        result = models(task_type)
        result["neural_network"].set_params(hidden_layer_sizes=(4,))
        return result

    monkeypatch.setattr(workspace_training, "GroupShuffleSplit", FixedSplit)
    monkeypatch.setattr(workspace_training, "_models", candidates)
    # With this feature width and seed, MLP reserves rows 5 and 16.
    rows = [
        _row("c1ccccc1" if index == 5 else "CCC" if index % 2 else "CC",
             "Active" if index % 2 else "Inactive", "c1ccccc1" if index == 5 else "__acyclic__",
             "B" if index == 5 else "A")
        for index in range(20)
    ]
    rows += [_row("c1ccncc1", "Inactive", "c1ccncc1"), _row("Cc1ccncc1", "Active", "c1ccncc1")]
    _, _, logistic_manifest, logistic_ad = _train(tmp_path, rows, "pooled_multitarget")
    artifact, _, mlp_manifest, mlp_ad = _train(tmp_path, rows, "pooled_multitarget", "neural_network")

    assert logistic_manifest["training_records"] == 20
    assert logistic_manifest["fitted_reference"]["internal_validation_records"] == 0
    assert logistic_ad["fitted_target_counts"] == {"A": 19, "B": 1}
    assert mlp_manifest["training_records"] == 18
    assert mlp_manifest["fitted_reference"]["outer_training_records"] == 20
    assert mlp_manifest["fitted_reference"]["internal_validation_records"] == 2
    assert mlp_manifest["fitted_reference"]["target_counts"] == mlp_ad["fitted_target_counts"] == {"A": 18, "B": 0}
    assert all(row["target_identity"] == "A" for row in mlp_manifest["fitted_reference_rows"])
    assert [row["partition"] for row in logistic_manifest["split_assignments"]] == ["fitted"] * 20 + ["test"] * 2
    assignments = mlp_manifest["split_assignments"]
    assert {row["record_index"] for row in assignments if row["partition"] == "internal_validation"} == {5, 16}
    assert {row["record_index"] for row in assignments if row["partition"] == "test"} == {20, 21}
    assert {row["record_index"] for row in mlp_manifest["fitted_reference_rows"]} == set(range(20)) - {5, 16}
    assert mlp_ad["mean_max_similarity"] < logistic_ad["mean_max_similarity"]

    def unexpected_worker(**kwargs):
        pytest.fail("A validation-only target reached the prediction worker")

    monkeypatch.setattr(qsarify_app, "predict_workspace_deployment", unexpected_worker)
    status, body = _call(monkeypatch, tmp_path, FixtureStore(artifact=artifact), ["c1ccccc1"], "B")
    assert status == 422
    assert body["code"] == "target_not_fitted"
    assert body["applicability_domain"]["fitted_target_counts"] == {"A": 18, "B": 0}


@pytest.mark.parametrize("size", [10000, 10001])
def test_histogram_boosting_automatic_validation_tracks_optimization_rows(monkeypatch, size):
    from sklearn.ensemble._hist_gradient_boosting import gradient_boosting

    estimator = workspace_training._models("classification")["hist_gradient_boosting"]
    estimator.set_params(max_iter=2)
    features = np.arange(size).reshape(-1, 1)
    labels = features[:, 0] % 2
    observed_train = []
    original_split = gradient_boosting.train_test_split

    def capture_split(*args, **kwargs):
        X_train, X_val, y_train, y_val = original_split(*args, **kwargs)
        observed_train.extend(X_train[:, 0].astype(int))
        return X_train, X_val, y_train, y_val

    monkeypatch.setattr(gradient_boosting, "train_test_split", capture_split)
    outer_train = np.arange(size) + 7
    fitted = workspace_training._fit_candidate(estimator, features, labels, outer_train)
    assert estimator.do_early_stopping_ == (size > 10000)
    if observed_train:
        assert len(fitted) == 9000
        assert np.array_equal(fitted, outer_train[observed_train])
    else:
        assert size == 10000
        assert np.array_equal(fitted, outer_train)


@pytest.mark.parametrize("pooled", [False, True])
def test_deployment_curates_once_before_prediction_and_fitted_domain(monkeypatch, tmp_path, pooled):
    from services import workspace_prediction

    rows = [
        _row("Nc1ccccc1", "Active", "c1ccccc1"), _row("Cc1ccccc1", "Inactive", "c1ccccc1"),
        _row("NC1CCCCC1", "Active", "C1CCCCC1"), _row("CC1CCCCC1", "Inactive", "C1CCCCC1"),
    ]
    if pooled:
        rows += [{**row, "target_identity": "B"} for row in rows]
    architecture = "pooled_multitarget" if pooled else "separate_models"
    artifact, _, manifest, _ = _train(tmp_path, rows, architecture)
    parent = next(row["curated_smiles"] for row in manifest["fitted_reference_rows"] if row["curated_smiles"].startswith("N"))
    salt = parent.replace("N", "[NH3+]", 1) + ".[Cl-]"
    store = FixtureStore(artifact=artifact)
    target = "A" if pooled else None
    calls = []
    curate = workspace_prediction.curate_smiles_with_error

    def observe(smiles):
        calls.append(smiles)
        return curate(smiles)

    monkeypatch.setattr(workspace_prediction, "curate_smiles_with_error", observe)
    queries = [salt, " ", "not-a-smiles", parent, "C[Si](C)(C)C"]
    status, body = _call(monkeypatch, tmp_path, store, queries, target)
    assert status == 200
    assert calls == queries
    results = body["results"]
    assert [row["index"] for row in results] == list(range(len(queries)))
    assert [row["smiles"] for row in results] == queries
    assert results[0]["applicability_domain"]["max_similarity"] == 1.0
    for index in (0, 3):
        assert results[index]["curated_smiles"] == parent
        status, individual = _call(monkeypatch, tmp_path, store, [queries[index]], target)
        assert status == 200
        assert individual["results"][0] == {**results[index], "index": 0}
    for key in ("prediction_value", "probability_active", "applicability_domain"):
        assert results[0][key] == results[3][key]
    invalid = [results[i] for i in (1, 2, 4)]
    assert [row["error"] for row in invalid] == [
        "Blank SMILES string", "Invalid SMILES string", "Structure excluded by chemical curation",
    ]
    assert all(set(row) == {"index", "smiles", "curated_smiles", "error"} for row in invalid)

    def unexpected_worker(*args, **kwargs):
        pytest.fail("Invalid-only batch reached the worker")

    monkeypatch.setattr(workspace_prediction, "_run_worker", unexpected_worker)
    status, body = _call(monkeypatch, tmp_path, store, [row["smiles"] for row in invalid], target)
    assert status == 200
    assert body["results"] == [{**row, "index": index} for index, row in enumerate(invalid)]


@pytest.mark.parametrize(
    "sidecar_policy, registered_policy, compatible",
    [("current", "current", True), ("absent", "absent", True),
     ("future", "future", False), ("current", "absent", False),
     ("absent", "current", False), (None, None, False)],
)
def test_manifest_parent_policy_compatibility(tmp_path, sidecar_policy, registered_policy, compatible):
    artifact, path, manifest, _ = _train(tmp_path, _partition_records())
    for document, policy in ((manifest, sidecar_policy), (artifact["manifest"], registered_policy)):
        assert document.pop("curation_policy") == workspace_training.CURATION_POLICY
        if policy != "absent":
            document["curation_policy"] = workspace_training.CURATION_POLICY if policy == "current" else policy
    contents = json.dumps(manifest).encode()
    path.write_bytes(contents)
    artifact["manifest"]["manifest_sha256"] = hashlib.sha256(contents).hexdigest()
    model = Path(artifact["artifact_path"])
    if compatible:
        assert workspace_training.load_workspace_fitted_references(model, artifact).target_counts == {"A": 2}
    else:
        with pytest.raises(workspace_training.WorkspaceReferenceUnavailable, match="curation policy"):
            workspace_training.load_workspace_fitted_references(model, artifact)
