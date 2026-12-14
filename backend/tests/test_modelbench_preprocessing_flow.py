"""Real Flask uploads, owner checks, fold instrumentation and artifact reload."""
import io
import json
import os
import subprocess
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import pytest
from imblearn.combine import SMOTETomek
from sklearn.impute import SimpleImputer
from sklearn.metrics import get_scorer
from sklearn.model_selection import GridSearchCV, StratifiedKFold, train_test_split
from sklearn.preprocessing import OneHotEncoder

import app as server

MODEL = "DecisionTreeClassifier"
BASE = "/api/training/"
ROUTES = {"train": {"model_names": [MODEL]}, "tune-hyperparameters": {"model_name": MODEL}}


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setitem(server.app.config, "MODEL_FOLDER", str(tmp_path))
    monkeypatch.setitem(server.app.config, "UPLOAD_FOLDER", str(tmp_path))
    monkeypatch.setattr(server.executor, "submit", lambda fn, *args: fn(*args))
    monkeypatch.setattr(server, "get_tuning_param_grids", lambda: {MODEL: {"max_depth": [2, 5]}})
    rows = [("C" * length + suffix, "Active" if j < 2 else "Inactive")
            for length in range(2, 12) for j, suffix in enumerate(["O", "N", "Cl", "Br", "F", "=O"])]
    frame = pd.DataFrame(rows, columns=["smiles", "bioactivity_class"])
    book = io.BytesIO()
    frame.iloc[30:].to_excel(book, index=False)
    book.seek(0)
    with server.app.test_client() as client:
        server.limiter.reset()
        upload = client.post(BASE + "upload", data={"files": [
            (io.BytesIO(frame.iloc[:30].to_csv(index=False).encode()), "a.csv"), (book, "b.xlsx"),
        ]})
        assert upload.status_code == 200, upload.get_json()
        yield client
        server.limiter.reset()


def process(client, strategy="mean", sample=False):
    response = client.post(BASE + "process-data", json={
        "use_physchem": True, "physchem": {"descriptors": ["MolWt", "MolLogP"], "missing_strategy": strategy},
        "use_resampling": sample,
    })
    assert response.status_code == 200, response.get_json()
    body = response.get_json()
    saved = server.processed_data_store[body["data_id"]]["processed_data"]
    assert body["summary"]["preprocessing"] == saved["preprocessing"]
    assert body["summary"]["processed_shape"] == [60, 2]
    assert body["summary"]["resampled_distribution"] is None
    return body["data_id"], saved


def _scope_and_current(client, slot=None):
    with client.session_transaction() as session:
        scope = (session[server.TASK_OWNER_SESSION_KEY], session.sid)
    state = server.modelbench.scopes.get(scope, {})
    return scope, state.get("slots", {}).get(slot)


def _seed_base(client, data_id):
    """Create a successful owned base for isolated tuning checks."""
    scope, current = _scope_and_current(client)
    if current and server.modelbench.tasks.get(current, {}).get("status") == "complete":
        return current
    reservation = server.modelbench.reserve(scope, {
        "type": "training", "data_id": data_id, "expected_task_id": current,
    })
    server.modelbench.claim(scope, "training", reservation)
    processed = server.modelbench.data[data_id]["processed_data"]
    server.run_training_task(
        reservation["task_id"],
        {"processed_data": processed, "owner_id": scope[0], "attempt": reservation},
        {"model_names": [MODEL]},
    )
    assert server.modelbench.tasks[reservation["task_id"]]["status"] == "complete"
    return reservation["task_id"]


def _reserve(client, route, data_id):
    tuning = route != "train"
    _, current = _scope_and_current(client, MODEL if tuning else None)
    body = {
        "type": "tuning" if tuning else "training",
        "data_id": data_id,
        "expected_task_id": current,
    }
    if tuning:
        body.update(model_name=MODEL, base_task_id=_seed_base(client, data_id))
    response = client.post(BASE + "cancel", json=body)
    assert response.status_code == 200, response.get_json()
    return response.get_json()


def submit(client, route, **params):
    data_id = params.get("data_id")
    if data_id is None:
        with client.session_transaction() as session:
            data_id = session.get("data_id")
    reservation = _reserve(client, route, data_id)
    response = client.post(BASE + route, json={**ROUTES[route], **params, **reservation})
    assert response.status_code == 202, response.get_json()
    task_id = reservation["task_id"]
    return task_id, client.get(BASE + "task-status/" + task_id).get_json()


@pytest.mark.parametrize("drop_first,sampling", [(False, False), (True, True)])
def test_categories_are_learned_per_fit_and_survive_download(client, monkeypatch, tmp_path, drop_first, sampling):
    # Each row has a unique target, so any leaked row would create an extra column.
    rows = [f"{'C' * n}{suffix},{'Active' if j < 2 else 'Inactive'},{(n-2)*6+j:05d}"
            for n in range(2, 12) for j, suffix in enumerate(["O", "N", "Cl", "Br", "F", "=O"])]
    csv = io.BytesIO(("smiles,bioactivity_class,protein_id\n" + "\n".join(rows)).encode())
    assert client.post(BASE + "upload", data={"files": (csv, "targets.csv")}).status_code == 200
    fits, artifacts = [], []
    fit, dump = OneHotEncoder.fit, joblib.dump

    def trace(self, frame, *args, **kwargs):
        result = fit(self, frame, *args, **kwargs)
        fits.append(self.categories_[0].tolist())
        return result

    def capture(pipe, path):
        artifacts.append(pipe)
        return dump(pipe, path)

    monkeypatch.setattr(OneHotEncoder, "fit", trace)
    monkeypatch.setattr(joblib, "dump", capture)
    monkeypatch.setattr(server, "GridSearchCV", lambda **kw: GridSearchCV(**{**kw, "n_jobs": 1}))
    response = client.post(BASE + "process-data", json={
        "use_physchem": {"descriptors": ["MolWt"]}, "use_one_hot": True,
        "one_hot_column": "protein_id", "one_hot_drop_first": drop_first, "use_resampling": sampling,
    })
    assert response.status_code == 200 and not fits
    body = response.get_json()
    assert body["summary"]["preprocessing"]["one_hot"]["enabled"]
    saved = server.processed_data_store[body["data_id"]]["processed_data"]
    X = pd.read_json(io.StringIO(saved["X"]), orient="split", dtype=False)
    y = pd.read_json(io.StringIO(saved["y"]), orient="split", typ="series")
    assert X.columns.tolist() == ["protein_id", "MolWt"]
    assert sorted(X.protein_id) == [f"{i:05d}" for i in range(60)]
    train, test, labels, _ = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
    folds = [sorted(train.iloc[i].protein_id) for i, _ in StratifiedKFold(3).split(train, labels)]
    categories = sorted(train.protein_id)
    names = ["protein_id_" + target for target in categories[int(drop_first):]] + ["MolWt"]
    for route in ROUTES:
        fits.clear()
        tuning = route != "train"
        task_id, task = submit(client, route, data_id=body["data_id"])
        assert task["status"] == "complete", task
        assert fits == (folds * 2 if tuning else []) + [categories]
        result = task["result"] if tuning else task["result"][MODEL]
        metadata = result["artifact_metadata"]
        policy = metadata["preprocessing"]
        assert metadata["feature_names"] == X.columns.tolist()
        assert policy["transformed_feature_names"] == names
        assert policy["one_hot"] == {"column": "protein_id", "categories": categories,
                                     "handle_unknown": "ignore", "drop_first": drop_first}
        assert set(result["plots"]["fi"]["features"]) <= set(names)
        assert json.loads(next(tmp_path.rglob(result["metadata_path"])).read_text())["preprocessing"] == policy
        download = "/download-tuned-model" if tuning else "/download-model"
        with client.get(download, query_string={"model_name": MODEL, "task_id": task_id}) as response:
            restored = joblib.load(io.BytesIO(response.data))
        encoded = restored.named_steps["features"]
        assert encoded.get_feature_names_out().tolist() == names
        assert encoded.transform(train).shape == (48, 49 - int(drop_first))
        assert (encoded.transform(train)[:, :-1].sum(axis=0) == 1).all()
        assert (encoded.transform(test)[:, :-1] == 0).all()
        np.testing.assert_array_equal(restored.predict(test), artifacts[-1].predict(test))
        np.testing.assert_array_equal(restored.predict_proba(test), artifacts[-1].predict_proba(test))


@pytest.mark.parametrize("route", ROUTES)
def test_feature_settings_bound_before_submission(client, route, monkeypatch):
    queued = []
    monkeypatch.setattr(server.executor, "submit", lambda *args: queued.append(args))

    def post(**extra):
        data_id = extra.get("data_id")
        if data_id is None:
            with client.session_transaction() as session:
                data_id = session.get("data_id")
        reservation = _reserve(client, route, data_id)
        return client.post(BASE + route, json={**ROUTES[route], **extra, **reservation})

    data_id, _ = process(client)
    for extra in ({"use_physchem": {"descriptors": ["TPSA"]}},
                  {"physchem": {"descriptors": ["MolLogP", "MolWt"]}},
                  {"use_fingerprints": {"type": "Morgan", "nbits": 64}},
                  {"fingerprints": {"nbits": 64}}, {"use_one_hot": "false"},
                  {"one_hot_drop_first": "false"}, {"use_one_hot": True}):
        assert post(data_id=data_id, **extra).status_code == 400
    response = client.post(BASE + "process-data", json={
        "use_physchem": {"descriptors": [" MolWt ", ""]},
        "use_fingerprints": True, "fingerprints": {"type": "rdkit", "nbits": 64, "radius": 4},
    })
    body = response.get_json()
    policy = body["summary"]["preprocessing"]
    assert policy["descriptors"] == ["MolWt"]
    assert policy["fingerprints"] == {"type": "RDKit", "nbits": 64, "radius": 4}
    for extra in ({"use_fingerprints": False}, {"fingerprints": {"type": "Morgan"}},
                  {"use_fingerprints": {"radius": 2}}, {"fingerprints": {"nbits": 128}}):
        rejected = post(data_id=body["data_id"], **extra)
        assert rejected.status_code == 400 and "Process the data again" in rejected.get_json()["error"]
    assert not queued
    assert post(use_physchem={"descriptors": ["MolWt"], "missing_strategy": "median"},
                fingerprints={"type": "RDKIT", "radius": 4}).status_code == 202
    assert len(queued) == 1


def test_one_hot_boolean_controls_and_optional_missing_column(client):
    options = {"use_physchem": {"descriptors": ["MolWt"]}, "one_hot_column": "protein_id"}
    for key in ("use_one_hot", "one_hot_drop_first"):
        for invalid in ("false", 0, None):
            response = client.post(BASE + "process-data", json={**options, key: invalid})
            assert response.status_code == 400 and key in response.get_json()["error"]
    for switches in ({}, {"use_one_hot": False, "one_hot_drop_first": False}, {"use_one_hot": True}):
        response = client.post(BASE + "process-data", json={**options, **switches})
        assert response.status_code == 200
        summary = response.get_json()["summary"]
        assert summary["processed_shape"] == [60, 1]
        status = summary["preprocessing"]["one_hot"]
        assert status["enabled"] is False and status["drop_first"] is False
        if switches.get("use_one_hot"):
            assert "protein_id" in status["skipped_reason"] and "absent" in status["skipped_reason"]
        else:
            assert "skipped_reason" not in status


@pytest.mark.parametrize("strategy", ["mean", "zero", "drop"])
@pytest.mark.parametrize("sample", [False, True])
def test_browser_matrix_and_reload(client, monkeypatch, tmp_path, strategy, sample):
    data_id, saved = process(client, strategy, sample)
    X = pd.read_json(io.StringIO(saved["X"]), orient="split")
    y = pd.read_json(io.StringIO(saved["y"]), orient="split", typ="series")
    train, test = train_test_split(X.index, test_size=0.2, random_state=42, stratify=y)
    X.loc[[train[0], test[0]], "MolWt"] = np.nan
    saved["X"] = X.to_json(orient="split")
    if strategy == "drop":
        train, test = train[1:], test[1:]
    folds = list(StratifiedKFold(3).split(X.loc[train], y.loc[train]))
    imputations, samplings, validations, artifacts = [], [], [], []
    fit, resample, dump = SimpleImputer.fit, SMOTETomek.fit_resample, joblib.dump

    def trace_fit(self, frame, *args, **kwargs):
        result = fit(self, frame, *args, **kwargs)
        imputations.append((list(frame.index), self.statistics_.copy()))
        return result

    def trace_sample(self, matrix, labels, *args, **kwargs):
        result = resample(self, matrix, labels, *args, **kwargs)
        samplings.append((list(labels.index), len(result[1])))
        return result

    def score(estimator, frame, labels):
        validations.append(list(frame.index))
        return get_scorer("f1_weighted")(estimator, frame, labels)

    def grid(**kwargs):
        assert kwargs["scoring"] == "f1_weighted" and kwargs["refit"]
        return GridSearchCV(**{**kwargs, "scoring": score, "n_jobs": 1, "verbose": 0})

    def capture(pipe, path):
        artifacts.append(pipe)
        return dump(pipe, path)

    monkeypatch.setattr(SimpleImputer, "fit", trace_fit)
    monkeypatch.setattr(SMOTETomek, "fit_resample", trace_sample)
    monkeypatch.setattr(server, "GridSearchCV", grid)
    monkeypatch.setattr(joblib, "dump", capture)
    for route in ROUTES:
        tuning = route != "train"
        imputations.clear()
        samplings.clear()
        validations.clear()
        # Training exercises omitted controls. Tuning echoes the browser choices.
        controls = {"physchem": {"missing_strategy": strategy}, "use_resampling": sample} if tuning else {}
        task_id, task = submit(client, route, data_id=data_id, **controls)
        assert task["status"] == "complete", task
        result = task["result"] if tuning else task["result"][MODEL]
        meta = result["artifact_metadata"]
        policy = meta["preprocessing"]
        assert policy["requested"] == {"missing_strategy": strategy, "use_resampling": sample}
        assert policy["imputer_strategy"] == strategy and policy["resampling"] is sample
        assert policy["train_dropped"] == policy["test_dropped"] == int(strategy == "drop")
        assert meta["train_rows"] == len(train) == policy["train_retained"]
        assert meta["test_rows"] == len(test) == policy["test_retained"] == np.sum(result["plots"]["cm"])
        expected = ([list(train[i]) for i, _ in folds] * 2 if tuning else []) + [list(train)]
        assert validations == ([list(train[j]) for _, j in folds] * 2 if tuning else [])
        assert [ids for ids, _ in imputations] == ([] if strategy == "drop" else expected)
        for ids, statistics in imputations:
            np.testing.assert_allclose(statistics.astype(float), X.loc[ids].mean() if strategy == "mean" else [0, 0])
        assert [ids for ids, _ in samplings] == (expected if sample else [])
        assert policy["train_after_sampling"] == (samplings[-1][1] if sample else len(train))
        assert policy["k_neighbors"] == (5 if sample else None)
        assert policy["fill_value"] == (0 if strategy == "zero" else None)
        assert policy["transformed_feature_names"] == meta["feature_names"] == list(X.columns)
        path = next(tmp_path.rglob(result["download_path"]))
        assert json.loads(path.with_name(result["metadata_path"]).read_text())["preprocessing"] == policy
        download = "/download-tuned-model" if tuning else "/download-model"
        with client.get(download, query_string={"model_name": MODEL, "task_id": task_id}) as response:
            restored = joblib.load(io.BytesIO(response.data))
        query = X.loc[test]
        assert list(restored.feature_names_in_) == list(X.columns)
        np.testing.assert_array_equal(restored.predict(query), artifacts[-1].predict(query))
        np.testing.assert_array_equal(restored.predict_proba(query), artifacts[-1].predict_proba(query))
        with pytest.raises(ValueError):
            restored.predict(query.iloc[:, ::-1])
        if strategy == "drop":
            with pytest.raises(ValueError):
                restored.predict(X)
        if tuning and sample:
            worker = Path(server.__file__).parent / "services" / "isolated_model_worker.py"
            complete = query.dropna()
            payload = {"operation": "predict_features", "artifact_path": str(path),
                       "expected_sha256": meta["model_sha256"], "features": complete.values.tolist()}
            run = subprocess.run([sys.executable, "-I", str(worker)], text=True, capture_output=True,
                                 input=json.dumps(payload), timeout=45,
                                 env={**os.environ, "QSARIFY_MODEL_ARTIFACT_ROOT": str(tmp_path)})
            assert run.returncode == 0, run.stderr
            rows = json.loads(run.stdout)["results"]
            np.testing.assert_array_equal([row["prediction"] for row in rows], restored.predict(complete))
            np.testing.assert_allclose([row["probabilities"] for row in rows], restored.predict_proba(complete))
        if strategy == "zero" and sample:
            kind = "tuning" if tuning else "training"
            assert client.post(BASE + "update-session-data", json={"type": kind, "task_id": task_id}).status_code == 200
            report = "/download-tuning-report" if tuning else "/download-base-report"
            html = client.get(report, query_string={"model_name": MODEL, "task_id": task_id}).get_data(as_text=True)
            assert "Fitted preprocessing" in html and "SMOTETomek" in html and "train_after_sampling" in html


@pytest.mark.parametrize("route", ROUTES)
def test_stale_foreign_expired_and_conflicting_requests_never_queue(client, monkeypatch, route):
    first, _ = process(client)
    current, _ = process(client, "drop")
    monkeypatch.setattr(server.executor, "submit", lambda *_: pytest.fail("invalid job submitted"))

    def post(**options):
        reservation = _reserve(client, route, options.get("data_id"))
        return client.post(BASE + route, json={**ROUTES[route], **options, **reservation})

    for invalid, expected in ((first, 403), (None, 400), ("", 400)):
        reservation = _reserve(client, route, current)
        assert client.post(BASE + route, json={**ROUTES[route], **reservation, "data_id": invalid}).status_code == expected
    for options in ({"use_resampling": True}, {"use_resampling": "false"}, {"missing_strategy": "mean"},
                    {"physchem": {"missing_strategy": "zero"}}, {"use_physchem": False}):
        assert post(data_id=current, **options).status_code == 400
    with server.app.test_client() as other:
        with other.session_transaction() as session:
            session["data_id"] = current
            session[server.TASK_OWNER_SESSION_KEY] = "foreign" * 8
        assert other.post(BASE + route, json={**ROUTES[route], "data_id": current}).status_code == 403
    monkeypatch.setattr(server, "processed_data_store", server.BoundedTTLStore(max_entries=1, ttl_seconds=60))
    assert client.post(BASE + route, json={**ROUTES[route], "data_id": current}).status_code == 400


def test_validation_before_publish_and_upload_invalidation(client):
    data_id, _ = process(client)
    reservation = _reserve(client, "train", data_id)
    for options in ({"use_resampling": "true"}, {"use_physchem": {"missing_strategy": None}},
                    {"use_physchem": {"descriptors": ["unknown"]}}, {"use_physchem": {"descriptors": []}},
                    {"use_physchem": {"descriptors": ["MolWt", "MolWt"]}}):
        assert client.post(BASE + "process-data", json=options).status_code == 400
    with client.session_transaction() as session:
        assert session["data_id"] == data_id
    data = io.BytesIO(b"smiles,bioactivity_class\nCCO,Active\nCCN,Inactive\n")
    assert client.post(BASE + "upload", data={"files": (data, "new.csv")}).status_code == 200
    assert client.post(BASE + "train", json={**ROUTES["train"], "data_id": data_id, **reservation}).status_code == 403


@pytest.mark.parametrize("route", ROUTES)
def test_legacy_data_and_infeasible_fit(client, tmp_path, route):
    _, saved = process(client)
    del saved["preprocessing"]
    _, task = submit(client, route, use_physchem={"missing_strategy": "median"})
    assert task["status"] == "complete", task
    result = task["result"] if route != "train" else task["result"][MODEL]
    assert result["artifact_metadata"]["preprocessing"]["imputer"] == "median"
    path = next(tmp_path.rglob(result["download_path"]))
    before = path.read_bytes()
    saved["y"] = pd.Series([0] * 59 + [1]).to_json(orient="split")
    _, task = submit(client, route, use_resampling=True)
    assert task["status"] == "error" and "at least two" in task["error"]
    assert "result" not in task and path.read_bytes() == before


def test_insufficient_folds_and_nonfinite_search_publish_nothing(client, monkeypatch, tmp_path):
    data_id, saved = process(client)
    base_id = _seed_base(client, data_id)

    def artifacts():
        return {path: path.read_bytes() for path in tmp_path.rglob("*.pkl*")}

    # Tuning requires a successful base. Neither failure may replace it or publish a new fit.
    before = artifacts()
    assert {path.name for path in before} == {f"model_{MODEL}.pkl", f"model_{MODEL}.pkl.metadata.json"}
    assert all(path.parent.name == base_id for path in before)
    original = saved["y"]
    saved["y"] = pd.Series([0] * 57 + [1] * 3).to_json(orient="split")
    _, task = submit(client, "tune-hyperparameters")
    assert task["status"] == "error" and "three training rows" in task["error"]
    assert "result" not in task and artifacts() == before
    saved["y"] = original
    monkeypatch.setattr(server, "GridSearchCV", lambda **kw: GridSearchCV(
        **{**kw, "scoring": lambda *_: np.nan, "n_jobs": 1}))
    with pytest.warns(UserWarning, match="non-finite"):
        _, task = submit(client, "tune-hyperparameters")
    assert task["status"] == "error" and "finite score" in task["error"]
    assert "result" not in task and artifacts() == before


def test_held_out_features_do_not_change_tuning_or_refitted_statistics(client, tmp_path):
    data_id, saved = process(client, sample=True)
    X = pd.read_json(io.StringIO(saved["X"]), orient="split")
    y = pd.read_json(io.StringIO(saved["y"]), orient="split", typ="series")
    _, test = train_test_split(X.index, test_size=0.2, random_state=42, stratify=y)

    def tune():
        _, task = submit(client, "tune-hyperparameters", data_id=data_id)
        assert task["status"] == "complete", task
        result = task["result"]
        pipe = joblib.load(next(tmp_path.rglob(result["download_path"])))
        return result["best_params"], pipe.named_steps["imputer"].statistics_

    original, stats = tune()
    X.loc[test, "MolWt"] += 10000
    saved["X"] = X.to_json(orient="split")
    changed, new_stats = tune()
    assert changed == original
    np.testing.assert_array_equal(stats, new_stats)


def test_signed_in_snapshot_is_lost_on_account_change(client, monkeypatch):
    monkeypatch.setattr(server, "SUPABASE_URL", "https://auth.example.invalid")
    monkeypatch.setattr(server, "_verify_token", lambda token: {
        "sub": token, "iss": "https://auth.example.invalid/auth/v1",
    })
    headers = {"Authorization": "Bearer synthetic-account"}
    rows = [f"{'C' * n}{tail},{label}" for n in range(2, 12)
            for tail, label in (("O", "Active"), ("N", "Inactive"))]
    data = io.BytesIO(("smiles,bioactivity_class\n" + "\n".join(rows)).encode())
    assert client.post(BASE + "upload", data={"files": (data, "new.csv")}, headers=headers).status_code == 200
    processed = client.post(BASE + "process-data", headers=headers, json={
        "use_physchem": {"missing_strategy": "zero", "descriptors": ["MolWt"]},
        "use_resampling": False,
    }).get_json()
    params = {**ROUTES["train"], "data_id": processed["data_id"]}
    reservation = client.post(BASE + "cancel", headers=headers, json={
        "type": "training", "data_id": processed["data_id"], "expected_task_id": None,
    })
    assert reservation.status_code == 200, reservation.get_json()
    queued = client.post(BASE + "train", headers=headers, json={**params, **reservation.get_json()})
    assert queued.status_code == 202, queued.get_json()
    task_id = reservation.get_json()["task_id"]
    task = client.get(BASE + "task-status/" + task_id, headers=headers).get_json()
    assert task["result"][MODEL]["artifact_metadata"]["preprocessing"]["fill_value"] == 0
    other = {"Authorization": "Bearer other-account"}
    assert client.post(BASE + "train", headers=other, json=params).status_code == 403
    assert client.get(BASE + "task-status/" + task_id, headers=other).status_code == 404
