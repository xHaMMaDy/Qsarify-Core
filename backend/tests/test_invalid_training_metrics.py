"""Synthetic ModelBench jobs, strict API JSON, and pre-publication checks."""
import json
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

import numpy as np
import pandas as pd
import pytest
from sklearn.model_selection import GridSearchCV
from sklearn.pipeline import Pipeline
from sklearn.tree import DecisionTreeClassifier

import app as server


MODEL = "DecisionTreeClassifier"
API = "/api/training/"


@pytest.fixture
def client(monkeypatch, tmp_path):
    tasks = server.BoundedTTLStore(max_entries=500, ttl_seconds=21600, on_evict=server.discard_artifacts)
    data = server.BoundedTTLStore(max_entries=100, ttl_seconds=3600)
    scopes = server.BoundedTTLStore(max_entries=500, ttl_seconds=21600)
    monkeypatch.setattr(server, "tasks", tasks)
    monkeypatch.setattr(server, "processed_data_store", data)
    monkeypatch.setattr(server, "modelbench", server.ModelBenchRuns(scopes, data, tasks))
    monkeypatch.setitem(server.app.config, "MODEL_FOLDER", str(tmp_path))
    monkeypatch.setattr(server.executor, "submit", lambda fn, *args: fn(*args))
    monkeypatch.setattr(server, "get_tuning_param_grids", lambda: {MODEL: {"max_depth": [1, 2]}})
    monkeypatch.setattr(server, "GridSearchCV", lambda **kw: GridSearchCV(**{**kw, "n_jobs": 1}))
    server.limiter.reset()
    with server.app.test_client() as client:
        yield client
    server.limiter.reset()


def submit(client, labels=None, *, tune=False, features=None, **params):
    y = pd.Series([0, 1] * 20 if labels is None else labels)
    frame = pd.DataFrame({"value": y if features is None else features})
    owner, data_id = uuid4().hex, uuid4().hex
    with client.session_transaction() as session:
        session[server.TASK_OWNER_SESSION_KEY] = owner
        session["data_id"] = data_id
        scope = (owner, session.sid)
    processed = {"X": frame.to_json(orient="split"), "y": y.to_json(orient="split")}
    generation, _ = server.modelbench.begin_data(scope)
    assert server.modelbench.finish_data(scope, generation, data_id=data_id, processed=processed)
    route, values = ("tune-hyperparameters", {"model_name": MODEL}) if tune else ("train", {"model_names": [MODEL]})
    if tune:
        base = server.modelbench.reserve(scope, {"type": "training", "data_id": data_id, "expected_task_id": None})
        server.modelbench.claim(scope, "training", base)
        base_model = params.get("model_name", MODEL)
        assert server.modelbench.update(base["task_id"], status="complete",
                                        result={base_model: {"artifact_metadata": {}}})
        reservation_body = {"type": "tuning", "data_id": data_id, "base_task_id": base["task_id"],
                           "model_name": params.get("model_name", MODEL), "expected_task_id": None}
    else:
        reservation_body = {"type": "training", "data_id": data_id, "expected_task_id": None}
    reserved = client.post(API + "cancel", json=reservation_body)
    assert reserved.status_code == 200, reserved.get_json()
    queued = client.post(API + route, json={**values, **params, **reserved.get_json()})
    assert queued.status_code == 202, queued.get_json()
    task_id = queued.get_json()["task_id"]
    response = client.get(API + "task-status/" + task_id)
    assert response.status_code == 200
    task = json.loads(response.data, parse_constant=lambda value: pytest.fail(value))
    assert "owner_id" not in task
    if task["status"] == "error":
        assert "result" not in task and "download_path" not in response.text
        assert client.post(API + "update-session-data", json={
            "task_id": task_id, "type": "tuning" if tune else "training",
        }).status_code == 404
        path = "/download-tuned-model" if tune else "/download-model"
        assert client.get(path, query_string={"model_name": params.get("model_name", MODEL),
                                               "task_id": task_id}).status_code == 404
    return task


@pytest.mark.parametrize("tune", [False, True])
@pytest.mark.parametrize("negative,positive,reason", [
    (0, 0, "NO_EVALUABLE_ROWS"), (20, 0, "ONE_CLASS_INACTIVE"), (0, 20, "ONE_CLASS_ACTIVE"),
    (19, 1, "SINGLETON_MINORITY"), (1, 19, "SINGLETON_MINORITY"),
    (18, 2, "ONE_CLASS_INACTIVE"), (2, 18, "ONE_CLASS_ACTIVE"), (2, 2, "PARTITION_TOO_SMALL"),
])
def test_invalid_split_never_fits(client, monkeypatch, tmp_path, tune, negative, positive, reason):
    monkeypatch.setattr(Pipeline, "fit", lambda *_: pytest.fail("invalid fit"))
    task = submit(client, [0] * negative + [1] * positive, tune=tune)
    assert task["status"] == "error" and task["run_status"] == "INFEASIBLE_SPLIT"
    assert task["reason"] == reason and set(task["class_counts"]) == {"0", "1"}
    assert not list(tmp_path.rglob("*.pkl*"))


def test_post_filter_and_fold_support(client, monkeypatch, tmp_path):
    monkeypatch.setattr(Pipeline, "fit", lambda *_: pytest.fail("invalid fit"))
    assert submit(client, features=[np.nan, 1] * 20, missing_strategy="drop")["reason"] == "ONE_CLASS_ACTIVE"
    labels = [0] * 8 + [1] * 2
    assert submit(client, labels, test_size=0.5)["reason"] == "SINGLETON_MINORITY"
    assert submit(client, labels, test_size=0.5, use_resampling=True)["reason"] == "INSUFFICIENT_SMOTE_SUPPORT"
    assert submit(client, [0] * 57 + [1] * 3, tune=True)["reason"] == "INSUFFICIENT_CV_SUPPORT"
    assert not list(tmp_path.rglob("*.pkl*"))


def test_actual_cv_validation_partition_is_checked(client, monkeypatch):
    def bad_fold(_, X, y):
        yield np.arange(len(y)), np.flatnonzero(y == 0)

    monkeypatch.setattr(server.preprocessing.StratifiedKFold, "split", bad_fold)
    task = submit(client, tune=True)
    assert task["partition"] == "cv_validation_0" and task["reason"] == "ONE_CLASS_INACTIVE"


def test_singleton_test_is_descriptive_and_smallest_supported_cv_can_fit(client):
    result = submit(client, [0] * 16 + [1] * 4, tune=True, use_resampling=True)["result"]
    assert result["panel_status"] == "SINGLETON_MINORITY"
    assert result["artifact_metadata"]["preprocessing"]["k_neighbors"] == 1


def test_knn_search_preflights_actual_fold_sizes(client, monkeypatch, tmp_path):
    name = "KNeighborsClassifier"
    grid = {"n_neighbors": [22, 25]}
    monkeypatch.setattr(server, "get_tuning_param_grids", lambda: {name: grid})
    failed = submit(client, tune=True, model_name=name)
    assert failed["run_status"] == "ALL_CANDIDATES_FAILED"
    assert not list(tmp_path.rglob("*.pkl*"))
    grid["n_neighbors"].append(1)
    result = submit(client, tune=True, model_name=name)["result"]
    assert result["best_params"] == {"n_neighbors": 1}
    assert [item["index"] for item in result["failed_candidates"]] == [0, 1]
    assert all(item["reason"] == "INSUFFICIENT_NEIGHBORS" for item in result["failed_candidates"])


@pytest.mark.parametrize("value", [np.nan, np.inf, -np.inf])
def test_no_refit_for_nonfinite_search(client, monkeypatch, tmp_path, value):
    sizes = []
    fit = DecisionTreeClassifier.fit

    def trace(self, X, y, **kwargs):
        sizes.append(len(y))
        return fit(self, X, y, **kwargs)

    monkeypatch.setattr(DecisionTreeClassifier, "fit", trace)
    monkeypatch.setattr(server, "GridSearchCV", lambda **kw: GridSearchCV(
        **{**kw, "n_jobs": 1, "scoring": lambda *_: value}))
    with pytest.warns(UserWarning, match="non-finite"):
        task = submit(client, tune=True)
    assert task["run_status"] == "NO_FINITE_SELECTION_SCORE"
    assert len(task["failed_candidates"]) == 2 and all(c["cv_score"] is None for c in task["failed_candidates"])
    assert len(sizes) == 6 and max(sizes) < 32
    assert not list(tmp_path.rglob("*.pkl*"))


def test_all_fits_failed_and_partial_search_zero(client, monkeypatch, tmp_path):
    grid = {"max_depth": [-1, 0]}
    monkeypatch.setattr(server, "get_tuning_param_grids", lambda: {MODEL: grid})
    failed = submit(client, tune=True)
    assert failed["run_status"] == "ALL_CANDIDATES_FAILED"
    assert failed["failed_candidates"] == [
        {"index": i, "status": "CANDIDATE_FAILED", "cv_score": None, "reason": "CV_FIT_FAILED"}
        for i in range(2)
    ]
    assert not list(tmp_path.rglob("*.pkl*"))
    grid["max_depth"] = [-1, 1]
    monkeypatch.setattr(server, "GridSearchCV", lambda **kw: GridSearchCV(
        **{**kw, "n_jobs": 1, "scoring": lambda *_: 0.0}))
    with pytest.warns(UserWarning):
        task = submit(client, tune=True)
    result = task["result"]
    assert result["best_params"] == {"max_depth": 1} and result["cv_score"] == 0
    assert result["failed_candidates"] == [
        {"index": 0, "status": "CANDIDATE_FAILED", "cv_score": None, "reason": "NONFINITE_CV_SCORE"}]
    assert len(list(tmp_path.rglob("*.pkl"))) == 1


def test_failed_knn_fits_keep_original_indices_and_preflight_reasons(client, monkeypatch, tmp_path):
    name = "KNeighborsClassifier"
    grid = {"n_neighbors": [0, 50, -1]}
    monkeypatch.setattr(server, "get_tuning_param_grids", lambda: {name: grid})
    failed = submit(client, tune=True, model_name=name)
    assert failed["run_status"] == "ALL_CANDIDATES_FAILED"
    assert [(item["index"], item["reason"]) for item in failed["failed_candidates"]] == [
        (0, "CV_FIT_FAILED"), (1, "INSUFFICIENT_NEIGHBORS"), (2, "CV_FIT_FAILED")
    ]
    assert not list(tmp_path.rglob("*.pkl*"))


def test_one_invalid_fold_excludes_candidate_even_with_finite_mean():
    cv = {"mean_test_score": [1, 0], "split0_test_score": [1, 0],
          "split1_test_score": [np.inf, 0], "split2_test_score": [1, 0]}
    assert server._select_modelbench_candidate(cv, {}) == 1


@pytest.mark.parametrize("tune", [False, True])
@pytest.mark.parametrize("bad", [
    [1], [0.5, 0.6], [-0.1, 1.1], [np.nan, 0], [np.inf, 0], [0, -np.inf], ["0", "1"],
])
def test_malformed_probabilities_block_publication(client, monkeypatch, tmp_path, tune, bad):
    monkeypatch.setattr(Pipeline, "predict_proba", lambda self, X: np.tile(bad, (len(X), 1)))
    task = submit(client, tune=tune)
    assert task["status"] == "error"
    assert (task if tune else task["failed_candidates"][MODEL])["reason"] == "INVALID_PROBABILITIES"
    assert not list(tmp_path.rglob("*.pkl*"))


@pytest.mark.parametrize("order,reason", [
    (None, "MISSING_CLASS_ORDER"), ([1, 0], "CLASS_ORDER_MISMATCH"), ([0, 0], "INVALID_CLASS_ORDER"),
    ([[0], [1]], "INVALID_CLASS_ORDER"),
])
def test_bad_class_order(client, monkeypatch, order, reason):
    monkeypatch.setattr(Pipeline, "classes_", property(lambda _: order))
    task = submit(client)
    assert task["failed_candidates"][MODEL]["reason"] == reason


@pytest.mark.parametrize("values", [[0, 1], [[0, 1]], [[0, 1], [1]], [[0.5, 0.5, 0]] * 2])
def test_probability_shape(values):
    model = SimpleNamespace(classes_=[0, 1], predict_proba=lambda _: values)
    with pytest.raises(server.ModelBenchError) as exc:
        server._modelbench_active_scores(model, [1, 2], np.array([0, 1]))
    assert exc.value.reason == "INVALID_PROBABILITIES"


def test_svc_follows_decision_margin_even_when_calibration_disagrees():
    model = SimpleNamespace(classes_=[0, 1], named_steps={"model": server.SVC()},
                            decision_function=lambda _: np.array([-0.1, 0.1]),
                            predict_proba=lambda _: [[0.4, 0.6], [0.6, 0.4]])
    np.testing.assert_equal(server._modelbench_active_scores(model, [1, 2], np.array([0, 1])), [0.6, 0.4])


@pytest.mark.parametrize("prediction,reason", [
    ([0] * 7, "INVALID_LABELS"), ([[0]] * 8, "INVALID_LABELS"), ([np.nan] * 8, "INVALID_LABELS"),
    ([np.inf] * 8, "INVALID_LABELS"), ([2] * 8, "INVALID_LABELS"), ([1] * 8, "THRESHOLD_MISMATCH"),
])
def test_invalid_prediction(client, monkeypatch, prediction, reason):
    monkeypatch.setattr(Pipeline, "predict", lambda self, X: prediction)
    task = submit(client)
    assert task["run_status"] == "ALL_CANDIDATES_FAILED" and task["failed_candidates"][MODEL]["reason"] == reason


@pytest.mark.parametrize("tune", [False, True])
def test_missing_probabilities_constant_predictions_remain_reviewable(client, monkeypatch, tmp_path, tune):
    monkeypatch.delattr(Pipeline, "predict_proba")
    task = submit(client, features=[1] * 40, tune=tune)
    result = task["result"] if tune else task["result"][MODEL]
    assert task["run_status"] == result["status"] == "COMPLETED_WITH_UNAVAILABLE_METRICS"
    assert result["plots"]["roc"] is None and result["metrics"]["f1"] == 0.0
    assert result["metrics"]["balanced_accuracy"] == 0.5
    for key, reason in {"mcc": "CONSTANT_PREDICTIONS", "precision": "NO_PREDICTED_ACTIVE",
                        "roc_auc": "MISSING_PROBABILITIES", "pr_auc": "MISSING_PROBABILITIES"}.items():
        assert result["metrics"][key] is None and result["metric_reasons"][key] == reason
    assert result["metrics"]["weighted avg"]["precision"] is None
    sidecar = json.loads(next(tmp_path.rglob("*.metadata.json")).read_text())
    assert sidecar["metric_reasons"] == result["metric_reasons"]
    assert sidecar["metrics"] == result["metrics"] and next(tmp_path.rglob("*.pkl")).is_file()


def test_zero_auc_and_negative_mcc_survive_report(client, monkeypatch):
    monkeypatch.setattr(Pipeline, "predict", lambda self, X: 1 - X.value.values)
    monkeypatch.setattr(Pipeline, "predict_proba", lambda self, X: np.column_stack([X.value, 1 - X.value]))
    result = submit(client)["result"][MODEL]
    assert result["status"] == "COMPLETED" and result["metrics"]["mcc"] == -1
    assert result["metrics"]["accuracy"] == result["plots"]["roc"]["auc"] == 0
    monkeypatch.setattr(server, "generate_plot_base64", lambda *args, **kw: "")
    html = server.generate_html_report("Test", MODEL, result, "hyperparameters")
    assert "AUC Score" in html and "-1.0000" in html and "0.0000" in html


def test_nonfinite_metric_cannot_publish(client, monkeypatch, tmp_path):
    monkeypatch.setattr(server, "roc_auc_score", lambda *_: np.inf)
    task = submit(client)
    assert task["failed_candidates"][MODEL]["reason"] == "NONFINITE_METRIC"
    assert not list(tmp_path.rglob("*.pkl*"))


def test_partial_training_excludes_failed_candidate(client, tmp_path):
    other = "KNeighborsClassifier"
    task = submit(client, model_names=[other, MODEL], hyperparameters={other: {"n_neighbors": 50}})
    assert task["status"] == "complete" and list(task["result"]) == [MODEL]
    assert task["failed_candidates"][other]["status"] == "CANDIDATE_FAILED"
    assert not list(tmp_path.rglob(f"*{other}*"))
    assert client.get("/download-model", query_string={"model_name": other}).status_code == 404


def test_sidecar_failure_leaves_no_download(client, monkeypatch, tmp_path):
    def fail(*args, **kwargs):
        raise OSError("simulated sidecar failure")

    monkeypatch.setattr(server, "_write_model_artifact_metadata", fail)
    assert submit(client)["run_status"] == "ALL_CANDIDATES_FAILED"
    assert not list(tmp_path.rglob("*.pkl*"))


def test_model_publication_failure_rolls_back_sidecar(client, monkeypatch, tmp_path):
    replace = server.os.replace

    def fail(source, destination):
        if Path(destination).suffix == ".pkl":
            raise OSError("simulated publication failure")
        return replace(source, destination)

    monkeypatch.setattr(server.os, "replace", fail)
    assert submit(client)["run_status"] == "ALL_CANDIDATES_FAILED"
    assert not list(tmp_path.rglob("*.pkl*"))


@pytest.mark.parametrize("truth,pred,r2,reason", [
    ([2], [7], None, "PARTITION_TOO_SMALL"), ([2, 2], [2, 2], None, "CONSTANT_OUTCOME"),
    ([2, 2], [7, 7], None, "CONSTANT_OUTCOME"), ([1, 3], [2, 2], 0.0, None),
    ([1, 3], [3, 1], -3.0, None), ([1, 3], [1, 3], 1.0, None),
])
def test_regression_support(truth, pred, r2, reason):
    result = server._modelbench_regression_metrics(truth, pred)
    assert result["metrics"]["r2"] == r2 and result["metric_reasons"].get("r2") == reason
    assert result["eligible_for_selection"] == (reason is None)
    assert result["metrics"]["mae"] == result["metrics"]["rmse"] == abs(truth[0] - pred[0])
    json.dumps(result, allow_nan=False)


@pytest.mark.parametrize("pred", [[0], [[1], [2]], [np.nan, 2], [np.inf, 2], [-np.inf, 2]])
def test_malformed_regression_vectors(pred):
    with pytest.raises(server.ModelBenchError):
        server._modelbench_regression_metrics([1, 2], pred)
