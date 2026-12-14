"""Offline Flask requests, real fits and deterministic interleavings."""
import io
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import joblib
import numpy as np
import pytest
from sklearn.pipeline import Pipeline

import app as server

API = "/api/training/"
MODEL = "LogisticRegression"
OTHER = "DecisionTreeClassifier"
BASE = ("/download-model", "/download-base-report")
TUNED = ("/download-tuned-model", "/download-tuning-report")


@pytest.fixture
def client(tmp_path, monkeypatch):
    tasks = server.BoundedTTLStore(max_entries=500, ttl_seconds=21600, on_evict=server.discard_artifacts)
    data = server.BoundedTTLStore(max_entries=100, ttl_seconds=3600)
    scopes = server.BoundedTTLStore(max_entries=500, ttl_seconds=21600)
    monkeypatch.setattr(server, "tasks", tasks)
    monkeypatch.setattr(server, "processed_data_store", data)
    monkeypatch.setattr(server, "modelbench", server.ModelBenchRuns(scopes, data, tasks))
    monkeypatch.setitem(server.app.config, "MODEL_FOLDER", str(tmp_path))
    monkeypatch.setitem(server.app.config, "UPLOAD_FOLDER", str(tmp_path))
    monkeypatch.setattr(server.executor, "submit", lambda function, *args: function(*args))
    monkeypatch.setattr(server, "generate_plot_base64", lambda *args, **kw: "AAAA")
    monkeypatch.setattr(server, "_verify_token", lambda token: {"sub": token, "iss": server.SUPABASE_URL + "/auth/v1"})
    search = server.GridSearchCV
    monkeypatch.setattr(server, "GridSearchCV", lambda **kw: search(**{**kw, "n_jobs": 1, "verbose": 0}))
    server.limiter.reset()
    yield server.app.test_client()
    server.limiter.reset()


def prepare(client, which="A"):
    rows = ["C" * j + x + "," + ("Active" if which == "B" or ((i < 4) == (which == "A")) else "Inactive")
            for i, x in enumerate(("O", "=O", "Cl", "F", "N", "#N", "Br", "I")) for j in range(2, 7)]
    data = ("smiles,bioactivity_class\n" + "\n".join(rows) + "\n").encode()
    assert client.post(API + "upload", data={"files": (io.BytesIO(data), "x.csv")}).status_code == 200
    return client.post(API + "process-data", json={"use_physchem": {"descriptors": ["MolWt"]}}).json["data_id"]


def reserve(client, data_id, previous=None, *, base=None, model=MODEL):
    body = dict(type="training", data_id=data_id, expected_task_id=previous)
    if base:
        body.update(type="tuning", model_name=model, base_task_id=base)
    response = client.post(API + "cancel", json=body)
    assert response.status_code == 200, response.json
    assert response.json["status"] == "reserved"
    assert response.json["kind"] == body["type"] and response.json["data_id"] == data_id
    return response.json


def submit(client, reservation, **params):
    tuning = reservation["kind"] == "tuning"
    body = {**reservation, **({} if tuning else {"model_names": [MODEL]}), **params}
    response = client.post(API + ("tune-hyperparameters" if tuning else "train"), json=body)
    assert response.status_code == 202 and response.json == {**reservation, "status": "pending"}, response.json
    task_id = reservation["task_id"]
    task = client.get(API + "task-status/" + task_id)
    assert task.status_code == 200, task.json
    assert task.json["task_id"] == task_id and task.json["data_id"] == reservation["data_id"]
    assert not any(key.startswith("_") or key == "owner_id" for key in task.json)
    return task.json


def check(client, task_id, routes=BASE, *, code=404, model=MODEL, history=False):
    query = dict(model_name=model, task_id=task_id)
    if history:
        query["history"] = "1"
    payloads = []
    for route in routes:
        with client.get(route, query_string=query) as response:
            assert response.status_code == code, (route, response.status_code)
            assert response.headers["Cache-Control"] == "private, no-store"
            if code == 200:
                name = response.headers["Content-Disposition"]
                assert task_id in name and ("history_" in name) == history
                if "report" in route:
                    assert task_id in response.text and ("Historical " in response.text) == history
                payloads.append(response.data)
    return payloads


@pytest.mark.parametrize("signed", [False, True])
def test_real_abc_and_explicit_history(client, signed):
    if signed:
        client.environ_base["HTTP_AUTHORIZATION"] = "Bearer account"
    data = prepare(client)
    a = submit(client, reserve(client, data))
    assert a["status"] == "complete", a
    aid = a["task_id"]
    tuned = submit(client, reserve(client, data, base=aid))
    tid = tuned["task_id"]
    assert tuned["status"] == "complete", tuned
    assert client.get("/get-status").json["status"] == "model_tuned"
    for task, routes in [(a, BASE), (tuned, TUNED)]:
        info = task["result"][MODEL] if task is a else task["result"]
        for key in ("data_id", "task_id", "kind"):
            assert info["artifact_metadata"][key] == task[key]
        payload = {"type": task["kind"], "task_id": task["task_id"], "results": {"forged": True}}
        assert client.post(API + "update-session-data", json=payload).status_code == 200
        assert client.post(API + "update-session-data", json={"type": task["kind"], "results": {}}).status_code == 400
        assert client.post(API + "update-session-data", json={**payload, "type": "wrong"}).status_code == 400
        check(client, task["task_id"], routes, model=OTHER)
        check(client, task["task_id"], TUNED if task is a else BASE)
        for route in routes:
            assert client.get(route + "?model_name=" + MODEL).status_code == 404
        for user in ("account", "other", None):
            other = server.app.test_client()
            if user:
                other.environ_base["HTTP_AUTHORIZATION"] = "Bearer " + user
            check(other, task["task_id"], routes)
            check(other, task["task_id"], routes, history=True)
            assert other.get("/task-status/" + task["task_id"]).status_code == 404
            assert other.post(API + "update-session-data", json=payload).status_code == 404
            assert other.post(API + "cancel", json=dict(type="training", data_id=data, expected_task_id=aid)).status_code == 403
    first, html = check(client, aid, code=200)
    assert "forged" not in html.decode() and joblib.load(io.BytesIO(first)).named_steps["model"]
    first_tuned = check(client, tid, TUNED, code=200)[0]
    bdata = prepare(client, "B")
    b = submit(client, reserve(client, bdata))
    assert b["status"] == "error" and b["run_status"] == "INFEASIBLE_SPLIT" and b["reason"]
    assert client.post(API + "update-session-data", json={"type": "training", "task_id": aid}).status_code == 404
    assert client.post(API + "cancel", json=dict(type="tuning", data_id=bdata, base_task_id=b["task_id"],
                                                model_name=MODEL, expected_task_id=None)).status_code == 409
    check(client, aid)
    check(client, tid, TUNED)
    check(client, b["task_id"], BASE + TUNED)
    check(client, b["task_id"], history=True)
    assert client.get("/get-status").json["status"] == "features_processed"
    cdata = prepare(client, "C")
    cid = submit(client, reserve(client, cdata))["task_id"]
    ctid = submit(client, reserve(client, cdata, base=cid))["task_id"]
    assert check(client, cid, code=200)[0] != first
    assert check(client, ctid, TUNED, code=200)[0] != first_tuned
    check(client, aid)
    check(client, tid, TUNED)
    assert check(client, aid, code=200, history=True)[0] == first
    assert check(client, tid, TUNED, code=200, history=True)[0] == first_tuned
    assert client.post(API + "reset").status_code == 200
    check(client, cid)
    check(client, ctid, TUNED)
    check(client, cid, code=200, history=True)
    assert client.get("/get-status").json["status"] == "empty"


def test_rejection_quota_and_late_posts(client, monkeypatch):
    data = prepare(client)
    first = reserve(client, data)
    a = submit(client, first)["task_id"]
    assert client.post("/train", json=first).status_code == 409
    stale = reserve(client, data, a)
    check(client, a)
    current = reserve(client, data, stale["task_id"])
    assert client.post("/train", json={**stale, "model_names": [MODEL]}).status_code == 409
    conflict = client.post(API + "cancel", json=dict(type="training", data_id=data, expected_task_id=a))
    assert conflict.status_code == 409 and conflict.json["current_task_id"] == current["task_id"]
    assert client.post("/train", json={**current, "data_id": "old"}).status_code == 403
    assert client.post("/train", json={**current, "model_names": []}).status_code == 400
    assert client.post("/train", json={**current, "model_names": [MODEL]}).status_code == 409
    check(client, a)
    third = reserve(client, data, current["task_id"])
    server.limiter.reset()
    monkeypatch.setitem(server.CORE_ANONYMOUS_LIMITS, "training", "1 per hour")
    c = submit(client, third)
    check(client, c["task_id"], code=200)
    fourth = reserve(client, data, c["task_id"])
    assert client.post("/train", json={**fourth, "model_names": [MODEL]}).status_code == 429
    check(client, c["task_id"])
    check(client, c["task_id"], code=200, history=True)


def test_failed_writes_partial_and_retune(client, monkeypatch):
    data = prepare(client)
    success = submit(client, reserve(client, data), model_names=[MODEL, OTHER])
    base = success["task_id"]
    old = submit(client, reserve(client, data, base=base))["task_id"]
    grids = server.get_tuning_param_grids
    monkeypatch.setattr(server, "get_tuning_param_grids", lambda: {OTHER: {"max_depth": [2]}, MODEL: grids()[MODEL]})
    other = submit(client, reserve(client, data, base=base, model=OTHER))["task_id"]
    sidecar = server._write_model_artifact_metadata

    def fail(*args, **kwargs):
        if kwargs["model_name"] == MODEL:
            raise OSError("metadata failed")
        return sidecar(*args, **kwargs)

    monkeypatch.setattr(server, "_write_model_artifact_metadata", fail)
    failed = submit(client, reserve(client, data, old, base=base))
    assert failed["status"] == "error" and "metadata failed" in failed["error"]
    check(client, old, TUNED)
    check(client, failed["task_id"], TUNED)
    check(client, other, TUNED, model=OTHER, code=200)
    partial = submit(client, reserve(client, data, base), model_names=[MODEL, OTHER])
    assert partial["status"] == "complete" and list(partial["result"]) == [OTHER]
    assert "metadata failed" in partial["failed_candidates"][MODEL]["error"]
    check(client, partial["task_id"])
    check(client, partial["task_id"], model=OTHER, code=200)
    check(client, other, TUNED, model=OTHER)
    bad = submit(client, reserve(client, data, partial["task_id"]))
    assert bad["run_status"] == "ALL_CANDIDATES_FAILED"
    check(client, bad["task_id"])
    check(client, partial["task_id"], model=OTHER, code=200, history=True)


def test_cancel_in_flight_and_concurrent_reservations(client, monkeypatch, tmp_path):
    data = prepare(client)
    a = reserve(client, data)
    with client.session_transaction() as session:
        scope = (session[server.TASK_OWNER_SESSION_KEY], session.sid)
    barrier = Barrier(2)

    def rotate():
        barrier.wait(timeout=10)
        try:
            return server.modelbench.reserve(scope, dict(type="training", data_id=data, expected_task_id=a["task_id"]))
        except server.RunConflict as conflict:
            assert conflict.status == 409
            return None

    with ThreadPoolExecutor(2) as pool:
        winners = [r for r in pool.map(lambda _: rotate(), range(2)) if r]
    assert len(winners) == 1
    attempt = {**winners[0], "status": "reserved"}
    task_id = attempt["task_id"]
    original = server._publish_modelbench
    replacement = {}

    def delayed(*args, **kw):
        result = original(*args, **kw)
        replacement.update(server.modelbench.reserve(scope, dict(type="training", data_id=data, expected_task_id=task_id)))
        return result

    monkeypatch.setattr(server, "_publish_modelbench", delayed)
    assert client.post("/train", json={**attempt, "model_names": [MODEL]}).status_code == 202
    assert client.get("/task-status/" + task_id).status_code == 404
    check(client, task_id, history=True)
    assert not list(tmp_path.rglob("*.pkl*"))
    monkeypatch.setattr(server, "_publish_modelbench", original)
    c = submit(client, {**replacement, "status": "reserved"})
    check(client, c["task_id"], code=200)
    assert client.post("/process-data", json=[]).status_code == 400
    check(client, c["task_id"])
    assert client.post("/train", json=attempt).status_code == 403


def test_file_integrity_and_expiry(client, monkeypatch):
    data = prepare(client)
    a = submit(client, reserve(client, data))
    aid = a["task_id"]
    folder = server.tasks[aid]["_folder"]
    for field in ("download_path", "metadata_path"):
        file = folder / a["result"][MODEL][field]
        raw = file.read_bytes()
        file.write_bytes(raw + b" ")
        check(client, aid)
        check(client, aid, history=True)
        file.write_bytes(raw)
    check(client, aid, code=200)
    now = server.time.monotonic()
    monkeypatch.setattr(server.time, "monotonic", lambda: now + server.processed_data_store.ttl_seconds + 1)
    check(client, aid)
    assert client.get(API + "task-status/" + aid).status_code == 404
    monkeypatch.setattr(server.time, "monotonic", lambda: now + server.tasks.ttl_seconds + 1)
    check(client, aid, history=True)
    assert not folder.exists()


def test_submission_failure_and_abandoned_upload(client, monkeypatch):
    data = prepare(client)
    a = submit(client, reserve(client, data))
    attempt = reserve(client, data, a["task_id"])

    def failed_submit(*_):
        raise RuntimeError("offline")

    monkeypatch.setattr(server.executor, "submit", failed_submit)
    assert client.post("/train", json={**attempt, "model_names": [MODEL]}).status_code == 500
    assert client.get("/task-status/" + attempt["task_id"]).json["status"] == "error"
    check(client, a["task_id"])
    assert client.post("/upload", data={}).status_code == 400
    assert client.post("/train", json=attempt).status_code == 403
    assert client.post("/process-data", json={}).status_code == 400


def test_preprocessing_and_supported_metrics_follow_the_task(client, monkeypatch):
    data = prepare(client)
    invalid = reserve(client, data)
    response = client.post("/train", json={**invalid, "model_names": [MODEL], "use_physchem": False})
    assert response.status_code == 400 and "Process the data again" in response.json["error"]
    stored = server.processed_data_store[data]["processed_data"]
    partitions, *_ = server._modelbench_inputs(stored, {})
    labels = partitions[3].to_numpy()
    with monkeypatch.context() as patch:
        patch.setattr(Pipeline, "predict", lambda self, X: 1 - labels)
        patch.setattr(Pipeline, "predict_proba", lambda self, X: np.column_stack([labels, 1 - labels]))
        first = submit(client, reserve(client, data, invalid["task_id"]))
    result = first["result"][MODEL]
    assert result["metrics"]["mcc"] == -1 and result["metrics"]["accuracy"] == result["plots"]["roc"]["auc"] == 0
    assert result["artifact_metadata"]["preprocessing"]["persisted_in_model_pipeline"] is True
    assert b"-1.0000" in check(client, first["task_id"], code=200)[1]
    with monkeypatch.context() as patch:
        patch.setattr(Pipeline, "predict", lambda self, X: np.zeros(len(X)))
        patch.delattr(Pipeline, "predict_proba")
        second = submit(client, reserve(client, data, first["task_id"]))
    result = second["result"][MODEL]
    assert result["metrics"]["mcc"] is None and result["metrics"]["f1"] == 0
    assert result["metric_reasons"]["mcc"] == "CONSTANT_PREDICTIONS"
    assert second["run_status"] == "COMPLETED_WITH_UNAVAILABLE_METRICS"
    check(client, second["task_id"], code=200)
    check(client, first["task_id"])


def test_while_rendering_and_after_account_change(client, monkeypatch):
    client.environ_base["HTTP_AUTHORIZATION"] = "Bearer account"
    data = prepare(client)
    a = submit(client, reserve(client, data))
    aid = a["task_id"]
    with client.session_transaction() as session:
        scope = (session[server.TASK_OWNER_SESSION_KEY], session.sid)
    next_attempt = {}

    def render(*args):
        next_attempt.update(server.modelbench.reserve(scope, dict(type="training", data_id=data, expected_task_id=aid)))
        return "obsolete"

    monkeypatch.setattr(server, "generate_html_report", render)
    assert client.get(BASE[1], query_string=dict(model_name=MODEL, task_id=aid)).status_code == 404
    b = submit(client, {**next_attempt, "status": "reserved"})
    client.environ_base["HTTP_AUTHORIZATION"] = "Bearer different-account"
    check(client, b["task_id"], history=True)
    client.environ_base["HTTP_AUTHORIZATION"] = "Bearer account"
    check(client, b["task_id"])


def test_late_data_generation_cannot_restore_previous_work(client):
    data = prepare(client)
    a = submit(client, reserve(client, data))
    with client.session_transaction() as session:
        scope = (session[server.TASK_OWNER_SESSION_KEY], session.sid)
    old, files = server.modelbench.begin_data(scope, keep_upload=True)
    current = prepare(client, "C")
    assert not server.modelbench.finish_data(scope, old, files=files)
    assert not server.modelbench.finish_data(scope, old, data_id=data, processed={"stale": True})
    c = submit(client, reserve(client, current))
    check(client, a["task_id"])
    check(client, c["task_id"], code=200)


def test_eviction_and_model_write_failure(client, monkeypatch, tmp_path):
    data = prepare(client)
    a = submit(client, reserve(client, data))
    aid = a["task_id"]
    folder = server.tasks[aid]["_folder"]
    monkeypatch.setattr(server.tasks, "max_entries", 1)
    b = reserve(client, data, aid)
    check(client, aid, code=200, history=True)
    replace = server.os.replace

    def fail(source, target):
        if str(target).endswith(".pkl"):
            raise OSError("model publication failed")
        return replace(source, target)

    monkeypatch.setattr(server.os, "replace", fail)
    task = submit(client, b)
    assert task["run_status"] == "ALL_CANDIDATES_FAILED" and "model publication failed" in task["error"]
    assert not folder.exists() and not list(tmp_path.rglob("*.pkl*"))
    check(client, aid, history=True)
    check(client, b["task_id"])


def test_tuning_reservation_cannot_cross_base_model_or_kind(client):
    data = prepare(client)
    base = submit(client, reserve(client, data), model_names=[MODEL, OTHER])["task_id"]
    tune = reserve(client, data, base=base)
    assert client.post("/train", json={**tune, "model_names": [MODEL]}).status_code == 409
    for mismatch in ({"model_name": OTHER}, {"base_task_id": "old"}, {"task_id": base}):
        assert client.post("/tune-hyperparameters", json={**tune, **mismatch}).status_code == 409
    assert client.post("/tune-hyperparameters", json={**tune, "data_id": "old"}).status_code == 403
    assert client.post("/tune-hyperparameters", json={"model_name": MODEL, "data_id": data}).status_code == 400
    reserve(client, data, base)
    assert client.post("/tune-hyperparameters", json=tune).status_code == 409
    check(client, tune["task_id"], TUNED, history=True)


def tree_base(client):
    data = prepare(client)
    fit = submit(client, reserve(client, data), model_names=[OTHER])
    assert fit["status"] == "complete"
    return data, fit["task_id"]


@pytest.mark.parametrize("capacity", [1, 2, 3])
def test_tuning_capacity_and_retry(client, monkeypatch, capacity):
    monkeypatch.setattr(server.tasks, "max_entries", capacity)
    monkeypatch.setattr(server, "get_tuning_param_grids", lambda: {OTHER: {"max_depth": [2]}})
    data, base = tree_base(client)
    folder = server.tasks[base]["_folder"]
    if capacity > 1:
        other = server.app.test_client()
        other_data, other_base = tree_base(other)
        other_folder = server.tasks[other_base]["_folder"]
    tune = reserve(client, data, base=base, model=OTHER)
    if capacity < 3:
        with monkeypatch.context() as patch:
            patch.setattr(server.executor, "submit", lambda *_: pytest.fail("unexpected dispatch"))
            refused = client.post(API + "tune-hyperparameters", json=tune)
            assert refused.status_code == 409
            assert ("two task slots" if capacity == 1 else "Retry later") in refused.json["error"]
            assert server.tasks.get(tune["task_id"]) is None
            assert client.get(API + "task-status/" + tune["task_id"]).status_code == 404
            assert "Reserve a new attempt" in client.post(API + "tune-hyperparameters", json=tune).json["error"]
        assert len(server.tasks) == capacity and folder.exists()
        check(client, base, model=OTHER, code=200)
        if capacity == 1:
            return
        # Only the other session's now-historical fit may be evicted, even
        # though the selected base is older.
        check(other, other_base, model=OTHER, code=200)
        reserve(other, other_data, other_base)
        check(other, other_base, model=OTHER, code=200, history=True)
        tune = reserve(client, data, tune["task_id"], base=base, model=OTHER)
    result = submit(client, tune)
    assert result["status"] == "complete" and len(server.tasks) == capacity
    assert folder.exists() and other_folder.exists() == (capacity == 3)
    check(client, base, model=OTHER, code=200)
    check(client, result["task_id"], TUNED, model=OTHER, code=200)
    check(other, result["task_id"], TUNED, model=OTHER, history=True)
    check(other, other_base, model=OTHER, code=200 if capacity == 3 else 404, history=capacity == 2)


def test_training_cannot_displace_queued_tuning_or_its_base(client, monkeypatch):
    monkeypatch.setattr(server.tasks, "max_entries", 2)
    data, base = tree_base(client)
    tune = reserve(client, data, base=base, model=OTHER)
    other = server.app.test_client()
    other_data = prepare(other)
    training = reserve(other, other_data)
    queued = []
    with monkeypatch.context() as patch:
        patch.setattr(server.executor, "submit", lambda *args: queued.append(args))
        assert submit(client, tune)["status"] == "pending"
        response = other.post(API + "train", json={**training, "model_names": [OTHER]})
        assert response.status_code == 409 and "capacity" in response.json["error"]
        assert len(queued) == 1 and server.tasks.get(training["task_id"]) is None
        check(client, base, model=OTHER, code=200)
        assert client.get(API + "task-status/" + tune["task_id"]).json["status"] == "pending"
    assert client.post(API + "reset").status_code == 200
    assert len(server.tasks) == 1 and server.tasks.get(tune["task_id"]) is None
    retry = reserve(other, other_data, training["task_id"])
    assert submit(other, retry, model_names=[OTHER])["status"] == "complete"
    worker, *args = queued[0]
    worker(*args)
    assert len(server.tasks) == 2 and server.tasks.get(tune["task_id"]) is None
    check(client, base, model=OTHER, history=True, code=200)
    check(other, retry["task_id"], model=OTHER, code=200)


def test_concurrent_tuning_last_slot_and_cancel_during_publication(client, monkeypatch, tmp_path):
    monkeypatch.setattr(server.tasks, "max_entries", 3)
    monkeypatch.setattr(server, "get_tuning_param_grids", lambda: {OTHER: {"max_depth": [2]}})
    clients = [client, server.app.test_client()]
    attempts = []
    for browser in clients:
        browser.environ_base["HTTP_AUTHORIZATION"] = "Bearer account"
        data, base = tree_base(browser)
        attempts.append(reserve(browser, data, base=base, model=OTHER))

    barrier = Barrier(2)
    queued = []

    def compete(i):
        barrier.wait(timeout=10)
        return clients[i].post(API + "tune-hyperparameters", json=attempts[i]).status_code

    with monkeypatch.context() as patch:
        patch.setattr(server.executor, "submit", lambda *args: queued.append(args))
        with ThreadPoolExecutor(2) as pool:
            codes = list(pool.map(compete, range(2)))
    assert sorted(codes) == [202, 409] and len(queued) == 1 and len(server.tasks) == 3
    winner, loser = codes.index(202), codes.index(409)
    accepted, denied = attempts[winner], attempts[loser]
    tid = accepted["task_id"]
    assert server.tasks[tid]["status"] == "pending" and server.tasks.get(denied["task_id"]) is None
    assert clients[loser].get(API + "task-status/" + tid).status_code == 404
    publish = server._publish_modelbench
    retried = []

    def cancel_after_write(*args, **kwargs):
        result = publish(*args, **kwargs)
        assert server.tasks[tid]["status"] == "running"
        retry = reserve(clients[loser], denied["data_id"], denied["task_id"],
                        base=denied["base_task_id"], model=OTHER)
        assert clients[loser].post(API + "tune-hyperparameters", json=retry).status_code == 409
        reserve(clients[winner], accepted["data_id"], tid, base=accepted["base_task_id"], model=OTHER)
        assert len(server.tasks) == 2 and server.tasks.get(tid) is None
        retried.append(reserve(clients[loser], denied["data_id"], retry["task_id"],
                               base=denied["base_task_id"], model=OTHER))
        return result

    with monkeypatch.context() as patch:
        patch.setattr(server, "_publish_modelbench", cancel_after_write)
        worker, *args = queued[0]
        worker(*args)
    assert not list(tmp_path.rglob(tid))
    check(clients[winner], tid, TUNED, model=OTHER, history=True)
    assert submit(clients[loser], retried[0])["status"] == "complete"
    for browser, attempt in zip(clients, attempts):
        check(browser, attempt["base_task_id"], model=OTHER, code=200)


@pytest.mark.parametrize("phase", ["admission", "pending", "running", "complete"])
def test_tuning_base_ttl_boundary(client, monkeypatch, tmp_path, phase):
    now = server.time.monotonic()
    monkeypatch.setattr(server.time, "monotonic", lambda: now)
    monkeypatch.setattr(server.tasks, "max_entries", 2)
    monkeypatch.setattr(server.tasks, "ttl_seconds", 10)
    monkeypatch.setattr(server, "get_tuning_param_grids", lambda: {OTHER: {"max_depth": [2]}})
    data, base = tree_base(client)
    folder = server.tasks[base]["_folder"]
    now += 9
    tune = reserve(client, data, base=base, model=OTHER)
    tid = tune["task_id"]
    queued = []
    admit = server.tasks.admit
    publish = server._publish_modelbench

    def expire_at_admission(*args, **kwargs):
        nonlocal now
        now += 1
        return admit(*args, **kwargs)

    def expire_after_write(*args, **kwargs):
        nonlocal now
        result = publish(*args, **kwargs)
        now += 1
        return result

    if phase == "admission":
        monkeypatch.setattr(server.tasks, "admit", expire_at_admission)
    if phase == "running":
        monkeypatch.setattr(server, "_publish_modelbench", expire_after_write)
    monkeypatch.setattr(server.executor, "submit", lambda *args: queued.append(args))
    response = client.post(API + "tune-hyperparameters", json=tune)
    if phase == "admission":
        assert response.status_code == 409 and "expired" in response.json["error"] and not queued
    else:
        assert response.status_code == 202
        worker, *args = queued[0]
        if phase == "pending":
            now += 1
            assert len(server.tasks) == 0
        worker(*args)
        if phase == "complete":
            check(client, tid, TUNED, model=OTHER, code=200)
            now += 1
            check(client, tid, TUNED, model=OTHER)
            check(client, tid, TUNED, model=OTHER, history=True, code=200)
            now += 9
    assert client.get(API + "task-status/" + tid).status_code == 404
    assert len(server.tasks) == 0 and not folder.exists() and not list(tmp_path.rglob(tid))
