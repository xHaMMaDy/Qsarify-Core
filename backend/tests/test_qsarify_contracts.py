"""Deterministic smoke tests for the QSARify scientific/API contracts.

These tests intentionally exercise the same helpers used by the Flask service.
They are lightweight release-gate tests, not a replacement for the manuscript
benchmark suite.
"""

import math
import hashlib
import json
import io
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import pytest
from rdkit import Chem
from rdkit.Chem import AllChem
from sklearn.model_selection import train_test_split

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app as qsarify_app  # noqa: E402

BUILTIN_MODEL_PATH = Path(qsarify_app.__file__).resolve().parent / "Model" / "final_tuned_model.pkl"
BUILTIN_MODEL_METADATA_PATH = BUILTIN_MODEL_PATH.with_suffix(".metadata.json")


def _require_bundled_model_fixture():
    if not BUILTIN_MODEL_PATH.is_file() or not BUILTIN_MODEL_METADATA_PATH.is_file():
        pytest.skip("This contract test requires the separately licensed bundled model artifact, which is excluded from the public source archive.")
from services.applicability_domain import (
    AD_STATUS_BORDERLINE,
    AD_STATUS_IN_DOMAIN,
    AD_STATUS_OUT_OF_DOMAIN,
    AD_STATUS_UNAVAILABLE,
    assess_molecule_applicability_domain,
    pack_fingerprint_matrix,
    similarity_status,
)


def test_morgan_fingerprint_has_requested_width():
    molecule = Chem.MolFromSmiles("CCO")

    fingerprint = qsarify_app.get_fingerprints(molecule, "Morgan", radius=2, nBits=128)

    assert fingerprint is not None
    assert len(fingerprint) == 128


def test_supported_fingerprint_types_have_requested_width():
    molecule = Chem.MolFromSmiles("c1ccccc1O")

    for fingerprint_type in ("Morgan", "RDKit", "Topological"):
        fingerprint = qsarify_app.get_fingerprints(molecule, fingerprint_type, radius=2, nBits=256)
        assert fingerprint is not None, fingerprint_type
        assert len(fingerprint) == 256


def test_default_physicochemical_descriptor_contract():
    molecule = Chem.MolFromSmiles("CCO")
    names = ["MolWt", "MolLogP", "NumHDonors", "NumHAcceptors", "TPSA"]

    values = qsarify_app.calculate_descriptors(molecule, names)

    assert len(values) == len(names)
    assert all(math.isfinite(float(value)) for value in values)


def test_imputation_is_fit_from_training_partition_only():
    X = pd.DataFrame({"feature": np.arange(1.0, 21.0)})
    y = pd.Series([0, 1] * 10, name="bioactivity_class")
    _, X_test_indices, _, _ = train_test_split(
        X,
        y,
        test_size=0.2,
        random_state=qsarify_app.SEED,
        stratify=y,
    )
    missing_index = X_test_indices.index[0]
    X.loc[missing_index, "feature"] = np.nan
    params = {"test_size": 0.2, "use_resampling": False, "physchem": {"missing_strategy": "mean"}}

    X_train, X_test, _, _ = qsarify_app._split_and_prepare_training_data(X, y, params)
    training_mean = X_train["feature"].mean()

    assert X_test.loc[missing_index, "feature"] == pytest.approx(training_mean)


def test_tuning_pipeline_contains_preprocessing_inside_cross_validation():
    y_train = pd.Series([0, 1] * 6, name="bioactivity_class")
    params = {"use_resampling": False, "physchem": {"missing_strategy": "mean"}}
    model = qsarify_app.get_models()["LogisticRegression"]
    estimator, grid = qsarify_app._build_tuning_pipeline(
        model,
        {"C": [0.1, 1.0]},
        params,
        y_train,
    )

    assert list(estimator.named_steps) == ["imputer", "model"]
    assert set(grid) == {"model__C"}


def test_tuning_pipeline_keeps_resampling_inside_cross_validation():
    y_train = pd.Series([0, 1] * 6, name="bioactivity_class")
    params = {"use_resampling": True, "physchem": {"missing_strategy": "mean"}}
    model = qsarify_app.get_models()["LogisticRegression"]
    estimator, _ = qsarify_app._build_tuning_pipeline(model, {"C": [1.0]}, params, y_train)

    assert list(estimator.named_steps) == ["imputer", "resampler", "model"]


def test_training_pipeline_persists_selected_preprocessing_boundary():
    y_train = pd.Series([0, 1] * 8, name="bioactivity_class")
    params = {"use_resampling": True, "physchem": {"missing_strategy": "mean"}}
    model = qsarify_app.get_models()["LogisticRegression"]

    estimator = qsarify_app._build_preprocessing_pipeline(model, params, y_train)

    assert list(estimator.named_steps) == ["imputer", "resampler", "model"]


def test_raw_training_split_keeps_missing_values_for_pipeline_fit():
    X = pd.DataFrame({"feature": [1.0, np.nan, 3.0, 4.0, 5.0, 6.0]})
    y = pd.Series([0, 1, 0, 1, 0, 1], name="bioactivity_class")
    params = {"test_size": 0.33, "use_resampling": False, "physchem": {"missing_strategy": "mean"}}

    X_train, X_test, _, _ = qsarify_app._split_raw_tuning_data(X, y, params)

    assert X_train["feature"].isna().any() or X_test["feature"].isna().any()

    estimator = qsarify_app._build_preprocessing_pipeline(
        qsarify_app.get_models()["LogisticRegression"], params, y_train=y.loc[X_train.index]
    )
    estimator.fit(X_train, y.loc[X_train.index])
    assert np.isfinite(estimator.predict_proba(X_test)[:, 1]).all()


def test_bounded_ttl_store_evicts_expired_and_old_entries(monkeypatch):
    now = [0.0]
    monkeypatch.setattr(qsarify_app.time, "monotonic", lambda: now[0])
    store = qsarify_app.BoundedTTLStore(max_entries=2, ttl_seconds=10)

    store["a"] = {"status": "pending"}
    store["b"] = {"status": "pending"}
    store["c"] = {"status": "pending"}

    assert len(store) == 2
    assert store.get("a") is None
    assert store.get("b")["status"] == "pending"

    now[0] = 11.0
    assert store.get("b") is None
    assert len(store) == 0


def test_model_registry_contains_paper_model_families():
    models = qsarify_app.get_models()
    expected = {
        "LogisticRegression",
        "KNeighborsClassifier",
        "SVC",
        "DecisionTreeClassifier",
        "RandomForestClassifier",
        "GradientBoostingClassifier",
        "AdaBoostClassifier",
        "MLPClassifier",
        "GaussianNB",
    }

    assert expected.issubset(models)


def test_prediction_endpoint_rejects_invalid_credentials(monkeypatch):
    monkeypatch.setattr(qsarify_app, "SUPABASE_URL", "https://auth.example.invalid")
    monkeypatch.setattr(qsarify_app, "SUPABASE_JWT_SECRET", None)
    client = qsarify_app.app.test_client()

    response = client.post("/predict", json={}, headers={"Authorization": "Invalid"})

    assert response.status_code == 401
    assert "error" in response.get_json()


def test_debug_test_endpoint_is_not_public(monkeypatch):
    monkeypatch.setattr(qsarify_app, "SUPABASE_URL", "https://auth.example.invalid")
    monkeypatch.setattr(qsarify_app, "SUPABASE_JWT_SECRET", None)
    client = qsarify_app.app.test_client()

    response = client.get("/api/test")

    assert response.status_code == 401


def test_request_logging_does_not_persist_json_values(caplog):
    with qsarify_app.app.test_request_context(
        "/api/predict",
        method="POST",
        json={"password": "do-not-log", "smiles": "CCO", "target_protein": "AChE"},
    ):
        with caplog.at_level("DEBUG", logger=qsarify_app.app_logger.name):
            qsarify_app.log_request_info()

    assert "do-not-log" not in caplog.text
    assert "Request JSON fields" in caplog.text


def test_process_data_route_does_not_write_raw_request_debug_log(tmp_path, monkeypatch):
    monkeypatch.setattr(qsarify_app, "LOG_DIR", str(tmp_path))
    with qsarify_app.app.test_request_context(
        "/api/training/process-data",
        method="POST",
        json={"smiles": "CCO", "password": "must-not-be-written"},
    ):
        response = qsarify_app.api_process_data()

    body, status = response
    assert status == 400
    assert "associated with this session" in body.get_json()["error"]
    assert not (tmp_path / "debug.log").exists()


def test_processed_data_requires_session_owner():
    runs = qsarify_app.modelbench
    scope = ("owner", "first")
    generation, _ = runs.begin_data(scope)
    assert runs.finish_data(scope, generation, data_id="private-data", processed={"X": "{}"})
    with pytest.raises(qsarify_app.RunConflict) as conflict:
        runs.reserve(("owner", "second"), dict(data_id="private-data", type="training", expected_task_id=None))
    assert conflict.value.status == 403


def test_training_rejects_data_id_from_another_session(monkeypatch):
    monkeypatch.setattr(qsarify_app, "SUPABASE_URL", "")
    monkeypatch.setattr(qsarify_app, "SUPABASE_JWT_SECRET", None)
    monkeypatch.setattr(qsarify_app, "FLASK_ENV", "development")
    client = qsarify_app.app.test_client()
    with client.session_transaction() as session_data:
        session_data["data_id"] = "session-owned-data"

    response = client.post("/train", json={"data_id": "another-session-data"})

    assert response.status_code == 403
    assert "not owned by this session" in response.get_json()["error"]


def test_task_status_rejects_legacy_task_without_session_binding(monkeypatch):
    monkeypatch.setattr(qsarify_app, "SUPABASE_URL", "")
    monkeypatch.setattr(qsarify_app, "SUPABASE_JWT_SECRET", None)
    monkeypatch.setattr(qsarify_app, "FLASK_ENV", "development")
    client = qsarify_app.app.test_client()
    owner_id = "task-owner-a-" + "x" * 32
    with client.session_transaction() as session_data:
        session_data[qsarify_app.TASK_OWNER_SESSION_KEY] = owner_id
    task_id = "task-owner-bound-test"
    qsarify_app.tasks[task_id] = {
        "owner_id": owner_id,
        "status": "complete",
        "result": {"ok": True},
    }

    response = client.get(f"/task-status/{task_id}")
    assert response.status_code == 404
    assert owner_id not in response.text

    other_client = qsarify_app.app.test_client()
    assert other_client.get(f"/task-status/{task_id}").status_code == 404


def test_generated_model_artifact_directories_are_owner_scoped(tmp_path, monkeypatch):
    monkeypatch.setitem(qsarify_app.app.config, "MODEL_FOLDER", str(tmp_path))
    first = qsarify_app._get_owned_model_folder("a" * 32)
    second = qsarify_app._get_owned_model_folder("b" * 32)

    assert first != second
    assert Path(first).parent == Path(second).parent
    assert Path(first).is_dir()
    assert Path(second).is_dir()


def test_owner_namespace_changes_with_authenticated_subject():
    with qsarify_app.app.test_request_context("/api/training/models-and-params"):
        qsarify_app.request.user = {"sub": "supabase-user-a"}
        first = qsarify_app._get_task_owner_id()
        qsarify_app.request.user = {"sub": "supabase-user-b"}
        second = qsarify_app._get_task_owner_id()

    assert first != second
    assert len(first) >= 32
    assert len(second) >= 32


def test_training_reset_preserves_owner_namespace(monkeypatch):
    monkeypatch.setattr(qsarify_app, "SUPABASE_URL", "")
    monkeypatch.setattr(qsarify_app, "SUPABASE_JWT_SECRET", None)
    monkeypatch.setattr(qsarify_app, "FLASK_ENV", "development")
    owner_id = "reset-owner-" + "z" * 28
    client = qsarify_app.app.test_client()
    with client.session_transaction() as session_data:
        session_data[qsarify_app.TASK_OWNER_SESSION_KEY] = owner_id

    response = client.post("/reset")

    assert response.status_code == 200
    with client.session_transaction() as session_data:
        assert session_data[qsarify_app.TASK_OWNER_SESSION_KEY] == owner_id


def test_model_download_never_uses_legacy_owner_filename(tmp_path, monkeypatch):
    monkeypatch.setattr(qsarify_app, "SUPABASE_URL", "")
    monkeypatch.setattr(qsarify_app, "SUPABASE_JWT_SECRET", None)
    monkeypatch.setattr(qsarify_app, "FLASK_ENV", "development")
    monkeypatch.setitem(qsarify_app.app.config, "MODEL_FOLDER", str(tmp_path))
    owner_id = "download-owner-" + "x" * 24
    other_owner_id = "download-other-" + "y" * 23
    filename = "model_RandomForestClassifier.pkl"
    Path(qsarify_app._get_owned_model_folder(other_owner_id), filename).write_bytes(b"other-user-model")

    client = qsarify_app.app.test_client()
    with client.session_transaction() as session_data:
        session_data[qsarify_app.TASK_OWNER_SESSION_KEY] = owner_id
    response = client.get("/download-model?model_name=RandomForestClassifier")
    assert response.status_code == 404

    Path(qsarify_app._get_owned_model_folder(owner_id), filename).write_bytes(b"current-user-model")
    response = client.get("/download-model?model_name=RandomForestClassifier")
    assert response.status_code == 404
    assert client.get("/download-model?model_name=RandomForestClassifier&task_id=unknown&history=1").status_code == 404


def test_model_artifact_metadata_records_digest_and_feature_schema(tmp_path):
    model_filename = "model_RandomForestClassifier.pkl"
    model_path = tmp_path / model_filename
    model_path.write_bytes(b"model-payload")

    metadata_filename, metadata = qsarify_app._write_model_artifact_metadata(
        str(tmp_path),
        model_filename,
        model_name="RandomForestClassifier",
        artifact_kind="trained_model",
        feature_names=["fp_0", "MolWt"],
        train_rows=8,
        test_rows=2,
        hyperparameters={"n_estimators": 10},
        metrics={"accuracy": 0.8},
        preprocessing={
            "imputer_strategy": "mean",
            "fit_scope": "training_partition_only",
            "persisted_in_model_pipeline": True,
        },
    )

    metadata_path = tmp_path / metadata_filename
    assert metadata_path.is_file()
    assert metadata["model_sha256"] == hashlib.sha256(b"model-payload").hexdigest()
    assert metadata["feature_count"] == 2
    assert metadata["feature_names"] == ["fp_0", "MolWt"]
    assert metadata["train_rows"] == 8
    assert metadata["preprocessing"]["fit_scope"] == "training_partition_only"
    assert json.loads(metadata_path.read_text(encoding="utf-8"))["schema_version"] == "1.0"


def test_training_task_saves_a_preprocessing_pipeline_and_metadata(tmp_path, monkeypatch):
    monkeypatch.setitem(qsarify_app.app.config, "MODEL_FOLDER", str(tmp_path))
    owner_id = "training-owner-" + "x" * 24
    X = pd.DataFrame(
        {
            "feature_a": np.linspace(0.0, 1.0, 40),
            "feature_b": [np.nan if index == 0 else float(index % 5) for index in range(40)],
        }
    )
    y = pd.Series([0, 1] * 20, name="bioactivity_class")
    scope = (owner_id, "first")
    runs = qsarify_app.modelbench
    generation, _ = runs.begin_data(scope)
    processed = {"X": X.to_json(orient="split"), "y": y.to_json(orient="split")}
    assert runs.finish_data(scope, generation, data_id="pipeline-data", processed=processed)
    reservation = runs.reserve(scope, dict(type="training", expected_task_id=None, data_id="pipeline-data"))
    attempt, _ = runs.claim(scope, "training", reservation)
    task_id = attempt["task_id"]
    params = {
        "model_names": ["LogisticRegression"],
        "hyperparameters": {"LogisticRegression": {}},
        "test_size": 0.2,
        "use_resampling": False,
        "physchem": {"missing_strategy": "mean"},
    }

    qsarify_app.run_training_task(
        task_id,
        {"owner_id": owner_id, "attempt": attempt, "processed_data": processed},
        params,
    )

    task = qsarify_app.tasks.get(task_id)
    assert task["status"] == "complete"
    result = task["result"]["LogisticRegression"]
    model_path = Path(qsarify_app._get_owned_model_folder(owner_id)) / task_id / result["download_path"]
    saved_pipeline = qsarify_app.joblib.load(model_path)
    assert list(saved_pipeline.named_steps) == ["imputer", "model"]
    assert result["artifact_metadata"]["preprocessing"]["persisted_in_model_pipeline"] is True


def test_external_api_helper_retries_transient_failures_with_bounded_timeout(monkeypatch):
    class FakeResponse:
        def __init__(self, status_code):
            self.status_code = status_code

        def raise_for_status(self):
            if self.status_code >= 400:
                raise qsarify_app.requests.HTTPError(response=self)

    responses = iter([FakeResponse(503), FakeResponse(200)])
    calls = []
    sleeps = []

    def fake_get(url, **kwargs):
        calls.append((url, kwargs))
        return next(responses)

    monkeypatch.setattr(qsarify_app.requests, "get", fake_get)
    monkeypatch.setattr(qsarify_app.time, "sleep", lambda seconds: sleeps.append(seconds))

    response = qsarify_app._get_external_response("https://example.invalid/data", timeout=7)

    assert response.status_code == 200
    assert len(calls) == 2
    assert all(call[1]["timeout"] == 7 for call in calls)
    assert sleeps == [1]


def test_external_api_helper_does_not_retry_non_transient_http_errors(monkeypatch):
    class NotFoundResponse:
        status_code = 404

        def raise_for_status(self):
            raise qsarify_app.requests.HTTPError(response=self)

    calls = []
    monkeypatch.setattr(qsarify_app.requests, "get", lambda *args, **kwargs: calls.append(kwargs) or NotFoundResponse())

    with pytest.raises(qsarify_app.requests.HTTPError):
        qsarify_app._get_external_response("https://example.invalid/missing")

    assert len(calls) == 1


@pytest.mark.parametrize(
    ("query", "message"),
    [
        ({"uniprot_id": "bad!"}, "UniProt"),
        ({"activity_type": "IC50&limit=999"}, "activity type"),
        ({"threshold": "nan"}, "Threshold"),
        ({"threshold": "0"}, "Threshold"),
    ],
)
def test_chembl_stream_rejects_malformed_query_parameters(query, message):
    with qsarify_app.app.test_request_context("/api/chembl-data-stream", query_string=query):
        response = qsarify_app.get_chembl_data_stream()

    body, status = response
    assert status == 400
    assert message in body.get_json()["error"]


def test_training_reset_does_not_delete_shared_model_artifacts(tmp_path, monkeypatch):
    model_path = tmp_path / "model_shared.pkl"
    model_path.write_bytes(b"model")
    monkeypatch.setitem(qsarify_app.app.config, "MODEL_FOLDER", str(tmp_path))

    with qsarify_app.app.test_request_context("/api/training/reset", method="POST"):
        response = qsarify_app.reset_session()

    assert response.status_code == 200
    assert model_path.is_file()
    assert response.get_json()["models_deleted"] is False


def test_runtime_state_uses_configured_directories():
    source_dir = Path(qsarify_app.__file__).resolve().parent
    runtime_dir = Path(qsarify_app.RUNTIME_DIR).resolve()

    assert runtime_dir != source_dir
    assert qsarify_app.app.config["SESSION_TYPE"] == "cachelib"
    assert runtime_dir in Path(qsarify_app.app.config["SESSION_CACHE_DIR"]).resolve().parents
    assert runtime_dir in Path(qsarify_app.app.config["MODEL_FOLDER"]).resolve().parents
    assert runtime_dir in Path(qsarify_app.app.config["UPLOAD_FOLDER"]).resolve().parents
    assert runtime_dir in Path(qsarify_app.LOG_DIR).resolve().parents


def test_prediction_endpoint_returns_builtin_model_contract(monkeypatch):
    """Exercise the real Flask route and bundled model without changing defaults."""
    _require_bundled_model_fixture()
    previous_model = qsarify_app.loaded_model_data
    monkeypatch.setattr(qsarify_app, "SUPABASE_URL", "")
    monkeypatch.setattr(qsarify_app, "SUPABASE_JWT_SECRET", None)
    monkeypatch.setattr(qsarify_app, "FLASK_ENV", "development")
    try:
        assert qsarify_app.load_model_data() is True
        client = qsarify_app.app.test_client()
        response = client.post(
            "/predict",
            json={"smiles": "CCO", "target_protein": "AChE"},
        )

        assert response.status_code == 200
        body = response.get_json()
        assert body["smiles"] == "CCO"
        assert body["target_protein"] == "AChE"
        assert body["prediction"] in {"Active", "Inactive"}
        assert 0.0 <= body["confidence"] <= 1.0
        assert body["applicability_domain"]["status"] in {
            AD_STATUS_IN_DOMAIN,
            AD_STATUS_BORDERLINE,
            AD_STATUS_OUT_OF_DOMAIN,
            AD_STATUS_UNAVAILABLE,
        }
        assert body["applicability_domain"]["reference_scope"] == "target_specific"
        assert body["applicability_domain"]["reference_target"] == "AChE"
    finally:
        qsarify_app.loaded_model_data = previous_model


def test_applicability_domain_uses_max_tanimoto_and_threshold_categories():
    query = np.asarray(AllChem.GetMorganFingerprintAsBitVect(Chem.MolFromSmiles("CCO"), 3, nBits=2048), dtype=np.uint8)
    packed = pack_fingerprint_matrix(np.asarray([query]))

    result = assess_molecule_applicability_domain(
        Chem.MolFromSmiles("CCO"),
        packed,
        np.asarray([int(query.sum())], dtype=np.int32),
    )
    assert result["max_similarity"] == 1.0
    assert result["status"] == AD_STATUS_IN_DOMAIN
    assert similarity_status(0.49) == AD_STATUS_BORDERLINE
    assert similarity_status(0.29) == AD_STATUS_OUT_OF_DOMAIN


def test_untrusted_model_uploads_cannot_be_enabled_in_flask():
    previous = qsarify_app.app.config.get("ALLOW_UNTRUSTED_MODEL_UPLOAD")
    qsarify_app.app.config["ALLOW_UNTRUSTED_MODEL_UPLOAD"] = True
    try:
        with qsarify_app.app.test_request_context("/ModelPlayground/predict", method="POST"):
            response, status = qsarify_app.ModelPlayground_predict()
    finally:
        qsarify_app.app.config["ALLOW_UNTRUSTED_MODEL_UPLOAD"] = previous

    assert status == 503
    assert response.get_json()["code"] == "isolated_model_worker_required"


def test_prediction_handler_rejects_missing_required_fields():
    with qsarify_app.app.test_request_context("/predict", method="POST", json={}):
        response = qsarify_app.predict()

    body, status = response
    assert status == 400
    assert "error" in body.get_json()


def test_prediction_handler_rejects_malformed_batch_items():
    with qsarify_app.app.test_request_context(
        "/predict", method="POST", json=[{"smiles": "CCO", "target_protein": "AChE"}, "not-an-object"]
    ):
        response = qsarify_app.predict()

    body, status = response
    assert status == 400
    assert body.get_json()["index"] == 1


def test_prediction_handler_rejects_invalid_target_before_model_call():
    with qsarify_app.app.test_request_context(
        "/predict", method="POST", json={"smiles": "CCO", "target_protein": "unknown"}
    ):
        response = qsarify_app.predict()

    body, status = response
    assert status == 400
    assert "Invalid target protein" in body.get_json()["error"]


def test_prediction_handler_rejects_oversized_smiles():
    oversized = "C" * (qsarify_app.MAX_PREDICTION_SMILES_LENGTH + 1)
    with qsarify_app.app.test_request_context(
        "/predict", method="POST", json={"smiles": oversized, "target_protein": "AChE"}
    ):
        response = qsarify_app.predict()

    body, status = response
    assert status == 413
    assert "maximum supported length" in body.get_json()["error"]


def test_training_upload_enforces_row_bound(monkeypatch):
    monkeypatch.setattr(qsarify_app, "MAX_TRAINING_UPLOAD_ROWS", 1)
    with qsarify_app.app.test_request_context(
        "/upload",
        method="POST",
        data={"files": (io.BytesIO(b"smiles,bioactivity_class\nCCO,Active\nCCN,Inactive\n"), "training.csv")},
        content_type="multipart/form-data",
    ):
        response = qsarify_app.upload_files()
    response_body, status = response

    assert status == 413
    assert "rows" in response_body.get_json()["error"]


def test_process_data_never_reuses_unowned_recent_uploads():
    with qsarify_app.app.test_request_context("/process-data", method="POST", json={}):
        response = qsarify_app.process_data()
    response_body, status = response

    assert status == 400
    assert "associated with this session" in response_body.get_json()["error"]


def test_process_data_reads_session_owned_upload_and_builds_features(tmp_path, monkeypatch):
    upload_path = tmp_path / "training.csv"
    upload_path.write_text("smiles,bioactivity_class\nCCO,Active\nCCN,Inactive\n", encoding="utf-8")
    monkeypatch.setitem(qsarify_app.app.config, "UPLOAD_FOLDER", str(tmp_path))

    with qsarify_app.app.test_request_context(
        "/process-data",
        method="POST",
        json={"use_fingerprints": {"enabled": True, "type": "Morgan", "radius": 2, "nbits": 8}},
    ):
        scope = qsarify_app._modelbench_scope()
        generation, _ = qsarify_app.modelbench.begin_data(scope)
        assert qsarify_app.modelbench.finish_data(scope, generation, files={"training.csv": {"path": str(upload_path)}})
        response = qsarify_app.process_data()

    assert response.status_code == 200
    body = response.get_json()
    assert body["summary"]["processed_shape"][0] == 2
    assert body["summary"]["processed_shape"][1] == 8
    assert body["data_id"]


def test_modelbench_recomputes_measured_labels_before_features(tmp_path, monkeypatch):
    monkeypatch.setitem(qsarify_app.app.config, "UPLOAD_FOLDER", str(tmp_path))
    fingerprints = qsarify_app.get_fingerprints
    observed = []

    def record_fingerprint(molecule, **kwargs):
        observed.append(Chem.MolToSmiles(molecule))
        return fingerprints(molecule, **kwargs)

    monkeypatch.setattr(qsarify_app, "get_fingerprints", record_fingerprint)
    measurements = pd.DataFrame({
        "smiles": ["CCO", "CCN", "CCC", "CCC", "COC", "CCCl"],
        "relation": [">", "<=", "=", ">", "=", "="],
        "standard_value": [10000, 10000, 100, 10000, None, 0],
        "standard_units": ["nM"] * 6,
    })
    legacy = measurements.assign(bioactivity_class=["Active", "Inactive"] * 3)
    control = pd.DataFrame({"smiles": ["CCO", "CCN"], "activity_id": [1, 2],
                            "bioactivity_class": ["Active", "Inactive"]})
    with qsarify_app.app.test_client() as client:
        for frame, labels in ((measurements, [0, 1]), (legacy, [0, 1]), (control, [1, 0])):
            observed.clear()
            uploaded = client.post("/api/training/upload", data={"files": (
                io.BytesIO(frame.to_csv(index=False).encode()), "training.csv",
            )})
            assert uploaded.status_code == 200
            if "standard_value" in frame:
                assert uploaded.get_json()["previews"]["training.csv"]["data"][4]["standard_value"] is None
            processed = client.post("/api/training/process-data", json={
                "use_fingerprints": {"enabled": True, "radius": 2, "nbits": 8},
            })
            assert processed.status_code == 200
            body = processed.get_json()
            assert body["summary"]["processed_shape"] == [2, 8]
            assert observed == ["CCO", "CCN"]
            assert json.loads(qsarify_app.processed_data_store[body["data_id"]]["processed_data"]["y"])["data"] == labels


def test_workspace_flask_curation_and_preparation_use_saved_cutoff(monkeypatch):
    monkeypatch.setattr(qsarify_app, "SUPABASE_URL", "")
    with qsarify_app.app.test_client() as client:
        curated = client.post("/api/target-intelligence/dataset-curate", json={
            "collection_config": {"threshold_nm": 500},
            "records": [
                {"smiles": "CCO", "standard_value": 500, "standard_relation": ">"},
                {"smiles": "CCN", "standard_value": 750, "standard_relation": "="},
                {"smiles": "CCF", "standard_value": 600, "standard_relation": ">="},
                {"smiles": "CCCl", "standard_value": None, "bioactivity_class": "Inactive"},
                {"smiles": "CCBr", "standard_value": "inf", "bioactivity_class": "Inactive"},
                {"smiles": "COC", "standard_value": 0, "bioactivity_class": "Inactive"},
            ],
        })
        assert curated.status_code == 200
        body = curated.get_json()
        assert body["summary"]["activity_threshold_nm"] == 500
        assert [row["bioactivity_class"] for row in body["records"]] == ["Inactive"] * 3
        assert body["summary"]["invalid_activity_rows"] == 3
        prepared = client.post("/api/target-intelligence/dataset-prepare", json={"records": body["records"]})
        assert prepared.status_code == 200
        assert prepared.get_json()["summary"]["label_counts"] == {"0": 3}


def test_study_flask_curate_and_prepare_reject_incompatible_endpoints(monkeypatch):
    monkeypatch.setattr(qsarify_app, "SUPABASE_URL", "")
    fixture = {"records": [
        {"smiles": "CCO", "standard_value": 25, "standard_type": "Ki"},
        {"smiles": "OCC", "standard_value": 100, "standard_type": "IC50"},
    ]}
    with qsarify_app.app.test_client() as client:
        for endpoint in ("dataset-curate", "dataset-prepare"):
            response = client.post(f"/api/target-intelligence/{endpoint}", json=fixture)
            assert response.status_code == 400
            assert "incompatible activity endpoints" in response.get_data(as_text=True)


def test_study_curation_preserves_pic50_control_for_regression(monkeypatch):
    monkeypatch.setattr(qsarify_app, "SUPABASE_URL", "")
    with qsarify_app.app.test_client() as client:
        curated = client.post("/api/target-intelligence/dataset-curate", json={
            "workspace_target_id": "00000000-0000-0000-0000-000000000030",
            "records": [
                {"smiles": "CCO", "standard_value": 100, "standard_relation": "="},
                {"smiles": "CCN", "pIC50": 6.0},
            ],
        })
        assert curated.status_code == 200
        records = curated.get_json()["records"]
        assert {row["smiles"]: row["pIC50"] for row in records} == {"CCO": 7.0, "CCN": 6.0}
        prepared = client.post("/api/target-intelligence/dataset-prepare", json={
            "records": records, "task_type": "regression",
        })
        assert prepared.status_code == 200
        assert prepared.get_json()["summary"]["label_counts"] == {"6.0": 1, "7.0": 1}


@pytest.mark.parametrize("target", ["MAO-B", "COX-2", "VISFATIN", "BACE1", "AChE"])
def test_configured_alzheimer_targets_have_uniprot_mappings(target):
    assert target in qsarify_app.PROTEIN_MAP
    assert qsarify_app.PROTEIN_MAP[target]


def test_ache_mapping_is_acetylcholinesterase():
    assert qsarify_app.PROTEIN_MAP["AChE"] == "P22303"


def test_builtin_target_vector_matches_benchmark_one_hot_order():
    expected_names = sorted(qsarify_app.PROTEIN_MAP)
    expected_ids = [qsarify_app.PROTEIN_MAP[name] for name in expected_names]

    assert qsarify_app.TARGET_PROTEIN_NAMES_ORDERED == expected_names
    assert qsarify_app.PROTEIN_IDS_ORDERED == expected_ids


def test_benchmark_feature_contract_places_target_block_after_fingerprints():
    from experiments.run_benchmark import build_features

    frame = pd.DataFrame(
        {
            "smiles": ["CCO", "c1ccccc1", "CCN", "CCCl"],
            "bioactivity_class": ["Active", "Inactive", "Active", "Inactive"],
            "target_name": ["AChE", "BACE1", "COX-2", "MAO-B"],
        }
    )
    X, _, metadata = build_features(
        frame,
        fingerprint_type="Morgan",
        fingerprint_radius=2,
        fingerprint_bits=16,
        descriptor_names=["MolWt"],
        one_hot_column="target_name",
        split_test_size=0.5,
        split_seed=42,
        split_strategy="random",
    )

    assert metadata["feature_order"] == ["fingerprints", "one_hot", "descriptors"]
    assert list(X.columns[:16]) == [f"fp_{i}" for i in range(16)]
    assert list(X.columns[-1:]) == ["MolWt"]


@pytest.mark.parametrize(
    "model_path",
    [
        pytest.param(BUILTIN_MODEL_PATH, id="bundled"),
        pytest.param(
            BUILTIN_MODEL_PATH.parent.parent / "experiments" / "b8-refit" / BUILTIN_MODEL_PATH.name,
            id="refit-candidate",
        ),
    ],
)
def test_builtin_model_metadata_matches_prediction_contract(model_path):
    metadata_path = model_path.with_suffix(".metadata.json")
    if not model_path.is_file() or not metadata_path.is_file():
        pytest.skip(f"Model binary and sidecar are required for {model_path.parent.name}")
    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    expected_counts = {
        "8a06f0d7b0eb66417eeffb1def27da0404698f7d8a64f92f1dc88baa85bc6529": (42374, 31193, 31193, 55, 11006),
        "6fad2c3b1dceab7a0a78a273565ab25bb3989bd9bf3bb952065f30976a9de3df": (30359, 30359, 30359, 0, 8803),
    }
    input_sha256 = metadata["input"]["sha256"]
    assert input_sha256 in expected_counts, f"Unknown training-input SHA-256: {input_sha256}"
    with model_path.open("rb") as model_file:
        assert hashlib.file_digest(model_file, "sha256").hexdigest() == metadata["model"]["sha256"]
    payload = joblib.load(model_path)
    assert input_sha256 == metadata["training_metadata"]["input_sha256"]
    assert input_sha256 == payload["training_metadata"]["input_sha256"]

    input_rows, feature_rows, reference_count, invalid_rows, duplicates = expected_counts[input_sha256]
    assert metadata["model"]["n_features_in"] == 2058
    assert metadata["feature_metadata"]["feature_order"] == ["fingerprints", "one_hot", "descriptors"]
    assert metadata["feature_metadata"]["target_name_order"] == sorted(qsarify_app.PROTEIN_MAP)
    assert metadata["input"]["rows_read"] == input_rows
    assert metadata["feature_metadata"]["row_count"] == feature_rows
    assert metadata["training_metadata"]["training_fingerprint_count"] == reference_count
    assert set(metadata["training_metadata"]["training_fingerprint_by_target"]) == set(qsarify_app.PROTEIN_MAP)
    assert set(payload["training_fingerprints_by_target"]) == set(qsarify_app.PROTEIN_MAP)
    assert metadata["feature_metadata"]["data_audit"]["invalid_activity_rows"] == invalid_rows
    assert metadata["feature_metadata"]["data_audit"]["duplicate_rows_collapsed"] == duplicates



@pytest.mark.parametrize("second_value,expected_labels", [(25, [1, 1]), (20000, [1, 0])])
@pytest.mark.parametrize("one_hot", [False, True])
@pytest.mark.parametrize("proteins", [("T1", "T2"), ("00123", "123")])
def test_modelbench_groups_canonical_structure_within_protein(tmp_path, monkeypatch, second_value, expected_labels, one_hot, proteins):
    monkeypatch.setitem(qsarify_app.app.config, "UPLOAD_FOLDER", str(tmp_path))
    first, second = proteins
    csv = f"smiles,protein_id,standard_value,standard_relation\nCCO,{first},100,=\nC(C)O,{second},{second_value},=\n"
    with qsarify_app.app.test_client() as client:
        uploaded = client.post("/api/training/upload", data={"files": (io.BytesIO(csv.encode()), "proteins.csv")})
        assert uploaded.status_code == 200
        response = client.post("/api/training/process-data", json={
            "use_fingerprints": {"enabled": True, "radius": 2, "nbits": 8},
            "use_one_hot": one_hot,
            "one_hot_column": "protein_id",
        })
    assert response.status_code == 200
    body = response.get_json()
    assert body["summary"]["processed_shape"] == [2, 9 if one_hot else 8]
    assert body["summary"]["activity_curation"]["conflicting_duplicate_groups"] == 0
    data = qsarify_app.processed_data_store[body["data_id"]]["processed_data"]
    assert json.loads(data["y"])["data"] == expected_labels
    if one_hot:
        features = pd.read_json(io.StringIO(data["X"]), orient="split", dtype=False)
        assert features["protein_id"].tolist() == [first, second]


def test_modelbench_conflicting_mixed_upload_counts_exclusion_before_features(tmp_path, monkeypatch):
    monkeypatch.setitem(qsarify_app.app.config, "UPLOAD_FOLDER", str(tmp_path))
    fingerprints = qsarify_app.get_fingerprints
    observed = []

    def record_fingerprint(molecule, **kwargs):
        observed.append(Chem.MolToSmiles(molecule))
        return fingerprints(molecule, **kwargs)

    monkeypatch.setattr(qsarify_app, "get_fingerprints", record_fingerprint)
    measured = b"smiles,protein_id,standard_value,standard_relation\nCCO,T1,25,=\n"
    conflicting = b"smiles,protein_id,bioactivity_class\nC(C)O,T1,Inactive\n"
    controls = b"CCN,T1,Active\nCCO,T2,Inactive\n"
    with qsarify_app.app.test_client() as client:
        for labels, expected_status, labels_expected in ((conflicting + controls, 200, [1, 0]), (conflicting, 400, [])):
            observed.clear()
            upload = client.post("/api/training/upload", data={"files": [
                (io.BytesIO(measured), "measured.csv"), (io.BytesIO(labels), "labels.csv"),
            ]})
            assert upload.status_code == 200
            response = client.post("/api/training/process-data", json={
                "use_fingerprints": {"enabled": True, "radius": 2, "nbits": 8},
            })
            assert response.status_code == expected_status
            body = response.get_json()
            audit = body["summary"]["activity_curation"]
            assert audit["conflicting_duplicate_groups"] == 1
            assert audit["conflicting_duplicate_rows"] == 2
            if expected_status == 200:
                assert observed == ["CCN", "CCO"]
                data = qsarify_app.processed_data_store[body["data_id"]]["processed_data"]
                assert json.loads(data["y"])["data"] == labels_expected
            else:
                assert observed == []


@pytest.mark.parametrize("extension", ["csv", "xlsx"])
def test_modelbench_mixed_upload_reconciles_numeric_protein_id(tmp_path, monkeypatch, extension):
    monkeypatch.setitem(qsarify_app.app.config, "UPLOAD_FOLDER", str(tmp_path))
    measured = io.BytesIO()
    frame = pd.DataFrame({"smiles": ["CCO"], "protein_id": [123], "standard_value": [25], "standard_relation": ["="]})
    if extension == "csv":
        measured.write(frame.to_csv(index=False).encode())
    else:
        pytest.importorskip("openpyxl")
        frame.to_excel(measured, index=False, engine="openpyxl")
    measured.seek(0)
    labels = io.BytesIO(b"smiles,protein_id,bioactivity_class\nC(C)O,123,Inactive\nCCN,T2,Active\n")
    with qsarify_app.app.test_client() as client:
        upload = client.post("/api/training/upload", data={"files": [
            (measured, f"measured.{extension}"), (labels, "labels.csv"),
        ]})
        assert upload.status_code == 200
        assert upload.get_json()["previews"][f"measured.{extension}"]["data"][0]["protein_id"] == "123"
        response = client.post("/api/training/process-data", json={
            "use_fingerprints": {"enabled": True, "radius": 2, "nbits": 8},
            "use_one_hot": True,
            "one_hot_column": "protein_id",
        })
    assert response.status_code == 200
    body = response.get_json()
    audit = body["summary"]["activity_curation"]
    assert audit["conflicting_duplicate_groups"] == 1
    assert audit["conflicting_duplicate_rows"] == 2
    assert body["summary"]["processed_shape"] == [1, 9]
    data = qsarify_app.processed_data_store[body["data_id"]]["processed_data"]
    assert json.loads(data["y"])["data"] == [1]
    assert json.loads(data["X"])["data"][0][0] == "T2"


@pytest.fixture
def modelbench_client(tmp_path, monkeypatch):
    monkeypatch.setitem(qsarify_app.app.config, "UPLOAD_FOLDER", str(tmp_path))
    qsarify_app.limiter.reset()
    try:
        with qsarify_app.app.test_client() as client:
            yield client
    finally:
        qsarify_app.limiter.reset()


@pytest.mark.parametrize("extension", ["csv", "xlsx"])
@pytest.mark.parametrize("one_hot", [False, True])
def test_modelbench_preserves_literal_na_and_null_target_ids(modelbench_client, extension, one_hot):
    upload_file = io.BytesIO()
    frame = pd.DataFrame({
        "smiles": ["CCO", "OCC", "CCN"], "protein_id": ["NA", "NULL", "NA"],
        "standard_value": [25, 20000, 25], "standard_relation": ["="] * 3,
    })
    if extension == "csv":
        upload_file.write(frame.to_csv(index=False).encode())
    else:
        pytest.importorskip("openpyxl")
        frame.to_excel(upload_file, index=False, engine="openpyxl")
    upload_file.seek(0)
    name = f"targets.{extension}"
    response = modelbench_client.post("/api/training/upload", data={"files": (upload_file, name)})
    assert response.status_code == 200
    assert [row["protein_id"] for row in response.get_json()["previews"][name]["data"]] == ["NA", "NULL", "NA"]
    response = modelbench_client.post("/api/training/process-data", json={
        "use_fingerprints": {"enabled": True, "radius": 2, "nbits": 8},
        "use_one_hot": one_hot, "one_hot_column": "protein_id",
    })
    assert response.status_code == 200
    payload = response.get_json()
    assert payload["summary"]["activity_curation"]["conflicting_duplicate_groups"] == 0
    assert payload["summary"]["processed_shape"] == [3, 9 if one_hot else 8]
    data = qsarify_app.processed_data_store[payload["data_id"]]["processed_data"]
    assert json.loads(data["y"])["data"] == [1, 0, 1]
    if one_hot:
        assert [row[0] for row in json.loads(data["X"])["data"]] == ["NA", "NULL", "NA"]


@pytest.mark.parametrize("mixed", [False, True], ids=["measured", "mixed"])
def test_modelbench_reuses_cutoff_and_filters_invalid_measurements(modelbench_client, mixed):
    measured = (
        b"smiles,protein_id,standard_value,standard_relation,standard_type,activity_threshold_nm,bioactivity_class\n"
        b"CCO,T1,500,>,IC50,500,Active\n"
        b"CCN,T1,550,>=,IC50,500,Active\n"
        b"CCF,T1,750,=,IC50,500,Active\n"
        b"CCCl,T1,NA,=,IC50,500,Inactive\n"
        b"CCBr,T1,inf,=,IC50,500,Inactive\n"
        b"COC,T1,0,=,IC50,500,Inactive\n"
        b"CCC,T1,25,=,IC50,500,Active\n"
    )
    files = [(io.BytesIO(measured), "measured.csv")]
    if mixed:
        files.append((io.BytesIO(b"smiles,protein_id,bioactivity_class\nCCCC,T1,Active\n"), "explicit.csv"))
    upload = modelbench_client.post("/api/training/upload", data={"files": files})
    assert upload.status_code == 200
    assert upload.get_json()["previews"]["measured.csv"]["data"][3]["standard_value"] is None
    response = modelbench_client.post("/api/training/process-data", json={
        "use_fingerprints": {"enabled": True, "radius": 2, "nbits": 8},
    })
    assert response.status_code == 200
    payload = response.get_json()
    audit = payload["summary"]["activity_curation"]
    assert audit["activity_threshold_nm"] == 500
    assert audit["invalid_activity_rows"] == 3
    assert audit["exclusion_counts"]["missing_activity"] == 1
    data = qsarify_app.processed_data_store[payload["data_id"]]["processed_data"]
    assert sorted(json.loads(data["y"])["data"]) == [0, 0, 0, 1] + ([1] if mixed else [])


@pytest.mark.parametrize("mixed", [False, True], ids=["measured", "mixed"])
def test_modelbench_rejects_incompatible_endpoints_before_features(modelbench_client, mixed):
    files = [(io.BytesIO(
        b"smiles,protein_id,standard_value,standard_type\nCCO,T1,25,Ki\nOCC,T1,100,IC50\n"
    ), "measured.csv")]
    if mixed:
        files.append((io.BytesIO(b"smiles,protein_id,bioactivity_class\nCCN,T1,Active\n"), "explicit.csv"))
    assert modelbench_client.post("/api/training/upload", data={"files": files}).status_code == 200
    response = modelbench_client.post("/api/training/process-data", json={
        "use_fingerprints": {"enabled": True, "radius": 2, "nbits": 8},
    })
    assert response.status_code == 400
    assert "incompatible activity endpoints" in response.get_json()["error"]


@pytest.mark.parametrize("multiple_targets", [False, True], ids=["one-target", "two-targets"])
@pytest.mark.parametrize("layout", ["single", "forward", "reverse"])
def test_modelbench_reconciles_class_only_audit_fixture_before_split(modelbench_client, monkeypatch, multiple_targets, layout):
    smiles = "CCO CCN CCOC CCC OCC CCCl CCBr CCF CC[NH3+].[Cl-] CCOO".split()
    targets = ["A"] * 10
    if multiple_targets:
        targets[4] = targets[8] = "B"
    labels = ["Active"] * 5 + ["Inactive"] * 5
    rows = [f"{smile},{target},{label}\n" for smile, target, label in zip(smiles, targets, labels, strict=True)]
    batches = [rows] if layout == "single" else [rows[:4], rows[4:]]
    files = [
        (io.BytesIO(("smiles,protein_id,bioactivity_class\n" + "".join(batch)).encode()), f"audit-{index}.csv")
        for index, batch in enumerate(batches)
    ]
    upload = modelbench_client.post("/api/training/upload", data={"files": files[::-1] if layout == "reverse" else files})
    assert upload.status_code == 200

    fingerprint = qsarify_app.get_fingerprints
    parents = []

    def record_fingerprint(molecule, **kwargs):
        parents.append(Chem.MolToSmiles(molecule))
        return fingerprint(molecule, **kwargs)

    monkeypatch.setattr(qsarify_app, "get_fingerprints", record_fingerprint)
    response = modelbench_client.post("/api/training/process-data", json={
        "use_fingerprints": {"radius": 2, "nbits": 32},
        "use_one_hot": True,
        "one_hot_column": "protein_id",
    })
    assert response.status_code == 200
    payload = response.get_json()
    summary = payload["summary"]
    audit = summary["activity_curation"]
    assert audit["input_rows"] == 10
    assert audit["duplicate_rows_collapsed"] == (0 if multiple_targets else 1)
    assert audit["conflicting_duplicate_groups"] == (0 if multiple_targets else 1)
    assert audit["conflicting_duplicate_rows"] == (0 if multiple_targets else 2)
    assert summary["processed_shape"] == [10 if multiple_targets else 7, 33]

    expected = {
        ("A", "CCO"): 1, ("A", "CCOC"): 1, ("A", "CCC"): 1,
        ("A", "CCCl"): 0, ("A", "CCBr"): 0, ("A", "CCF"): 0, ("A", "CCOO"): 0,
    }
    if multiple_targets:
        expected.update({("A", "CCN"): 1, ("B", "CCO"): 1, ("B", "CCN"): 0})
    stored = qsarify_app.processed_data_store[payload["data_id"]]["processed_data"]
    X = pd.read_json(io.StringIO(stored["X"]), orient="split")
    y = pd.read_json(io.StringIO(stored["y"]), orient="split", typ="series")
    X_train, X_test, y_train, y_test = qsarify_app._split_raw_tuning_data(X, y, {"test_size": 0.2})
    observed_partitions = []
    for features, classes in ((X_train, y_train), (X_test, y_test)):
        assert features.index.equals(classes.index)
        observed = set()
        for index, row in features.iterrows():
            parent = parents[index]
            target = row["protein_id"]
            pair = (target, parent)
            assert pair not in observed
            assert classes[index] == expected[pair]
            assert row.filter(like="fp_").tolist() == list(fingerprint(
                Chem.MolFromSmiles(parent), fp_type="Morgan", radius=2, nBits=32,
            ))
            observed.add(pair)
        observed_partitions.append(observed)
    train_pairs, test_pairs = observed_partitions
    assert train_pairs.isdisjoint(test_pairs)
    assert train_pairs | test_pairs == set(expected)


@pytest.mark.parametrize("strategy", ["union", "intersection"])
@pytest.mark.parametrize("reverse", [False, True])
def test_modelbench_reconciles_class_only_across_files(modelbench_client, strategy, reverse):
    first = [
        "CCO,00123,,1,one", "CCC,,Active,,three", "invalid,00123,Active,,one", "CCN,00123,Unknown,,one",
    ]
    second = [
        "OCC,00123,,1,one", "CCO,123,,0,two", "C(C)C,,Inactive,,four", ",123,Active,,two",
    ]
    files = []
    for name, target, rows in (("first.csv", "protein_id", first), ("second.csv", "target_identity", second)):
        data = f"smiles,{target},bioactivity_class,label,category\n" + "\n".join(rows[::-1] if reverse else rows)
        files.append((io.BytesIO(data.encode()), name))
    upload = modelbench_client.post("/api/training/upload", data={"files": files[::-1] if reverse else files})
    assert upload.status_code == 200
    response = modelbench_client.post("/api/training/process-data", json={
        "combine_strategy": strategy, "use_one_hot": True, "one_hot_column": "category",
    })
    assert response.status_code == 200
    payload = response.get_json()
    summary = payload["summary"]
    assert summary["processed_shape"] == [2, 1]
    audit = summary["activity_curation"]
    assert audit["input_rows"] == 8
    assert audit["legacy_label_aliases_normalized"] == 3
    assert audit["duplicate_groups_collapsed"] == audit["duplicate_rows_collapsed"] == 1
    assert audit["conflicting_duplicate_groups"] == 1
    assert audit["conflicting_duplicate_rows"] == 2
    assert audit["invalid_label_rows"] == 1
    assert audit["exclusion_counts"]["invalid_smiles"] == audit["exclusion_counts"]["missing_smiles"] == 1
    stored = qsarify_app.processed_data_store[payload["data_id"]]["processed_data"]
    X = pd.read_json(io.StringIO(stored["X"]), orient="split")
    y = pd.read_json(io.StringIO(stored["y"]), orient="split", typ="series")
    assert X.index.equals(y.index)
    assert dict(zip(X["category"], y, strict=True)) == {"one": 1, "two": 0}


def test_modelbench_reports_all_conflicting_class_only_rows(modelbench_client, monkeypatch):
    files = [
        (io.BytesIO(b"smiles,bioactivity_class,category\nCCO,Active,A\n"), "target-a.csv"),
        (io.BytesIO(b"smiles,bioactivity_class,category\nOCC,Inactive,B\n"), "target-b.csv"),
    ]
    assert modelbench_client.post("/api/training/upload", data={"files": files}).status_code == 200

    def unexpected_feature(*args, **kwargs):
        pytest.fail("Feature construction began without any reconciled rows")

    monkeypatch.setattr(qsarify_app.preprocessing, "OneHotEncoder", unexpected_feature)
    response = modelbench_client.post("/api/training/process-data", json={
        "use_one_hot": True, "one_hot_column": "category",
    })
    assert response.status_code == 400
    payload = response.get_json()
    assert "duplicate reconciliation" in payload["error"]
    audit = payload["summary"]["activity_curation"]
    assert "unspecified target" in audit["duplicate_policy"]
    assert audit["conflicting_duplicate_groups"] == 1
    assert audit["conflicting_duplicate_rows"] == 2
    assert audit["retained_observations"] == 0


@pytest.mark.parametrize("conflict", [False, True])
def test_modelbench_normalizes_legacy_classes_on_upload_in_either_order(modelbench_client, conflict):
    inputs = [f"CCO,{'Inactive' if conflict else ''},1", "CCN,,0", "CCC,Active,"]
    for rows in (inputs, inputs[::-1]):
        csv = "\n".join(["smiles,bioactivity_class,label", *rows, ""])
        upload = modelbench_client.post("/api/training/upload", data={
            "files": (io.BytesIO(csv.encode()), "legacy.csv"),
        })
        if conflict:
            assert upload.status_code == 400
            assert "conflicting bioactivity_class and legacy label values" in upload.get_json()["error"]
            continue
        assert upload.status_code == 200
        preview = upload.get_json()["previews"]["legacy.csv"]
        assert preview["columns"] == ["smiles", "bioactivity_class"]
        assert preview["legacy_label_aliases_normalized"] == 2
        response = modelbench_client.post("/api/training/process-data", json={
            "use_fingerprints": {"enabled": True, "radius": 2, "nbits": 8},
        })
        assert response.status_code == 200
        summary = response.get_json()["summary"]
        assert summary["activity_curation"]["legacy_label_aliases_normalized"] == 2
        assert summary["original_distribution"] == {"1": 2, "0": 1}
