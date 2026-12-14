"""Exercise anonymous compute through Flask's JWT and rate-limit hooks."""

import io

import pytest

import app as server


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(server, "SUPABASE_URL", "https://auth.example.invalid")
    monkeypatch.setattr(server, "_verify_token", lambda token: {
        "sub": token, "iss": "https://auth.example.invalid/auth/v1",
    })
    with server.app.test_client() as client:
        server.limiter.reset()
        yield client
        server.limiter.reset()


def assert_rate_limited(response):
    assert response.status_code == 429
    assert response.get_json()["code"] == "rate_limit_exceeded"
    assert "try again" in response.get_json()["error"].lower()
    assert int(response.headers["Retry-After"]) > 0


@pytest.mark.parametrize(
    ("method", "path", "payload", "quota", "unit"),
    [
        ("GET", "/api/chembl-data-stream?uniprot_id=P22303", None, "collection", "hour"),
        ("GET", "/api/chembl-data-stream?uniprot_id=P22303", None, "collection", "day"),
        ("POST", "/predict", {"smiles": "CCO", "target_protein": "AChE"}, "prediction", "minute"),
        ("POST", "/api/predict", {"smiles": "CCO", "target_protein": "AChE"}, "prediction", "day"),
        ("POST", "/api/predict", [{"smiles": "CCO", "target_protein": "AChE"}], "batch", "hour"),
    ],
)
def test_public_compute_limits_use_ip_and_exempt_accounts(client, monkeypatch, method, path, payload, quota, unit):
    monkeypatch.setitem(server.CORE_ANONYMOUS_LIMITS, quota, f"1 per {unit}")
    monkeypatch.setattr(server, "execute_analysis_stream", lambda *_: iter(['data: {"type":"result","data":[]}\n\n']))
    monkeypatch.setattr(server, "make_prediction", lambda smiles, target: {"prediction": "Active", "target_protein": target})
    kwargs = {"json": payload} if payload is not None else {}

    def call(ip, authorization=None):
        headers = {"X-QSARify-Client-IP": ip}
        if authorization:
            headers["Authorization"] = authorization
        return client.open(path, method=method, headers=headers, **kwargs)

    result = call("192.0.2.1")
    assert result.status_code == 200
    if method == "GET":
        assert result.mimetype == "text/event-stream"
        assert b'"type":"result"' in result.data
    else:
        assert result.get_json() == ([{"prediction": "Active", "target_protein": "AChE"}] if quota == "batch"
                                     else {"prediction": "Active", "target_protein": "AChE"})

    assert_rate_limited(call("192.0.2.1"))
    assert call("192.0.2.2").status_code == 200
    for _ in range(2):
        assert call("192.0.2.1", "Bearer test-account").status_code == 200
    assert call("192.0.2.1", "Invalid").status_code == 401


def test_prediction_batch_cap_and_quota_are_independent(client, monkeypatch):
    monkeypatch.setitem(server.CORE_ANONYMOUS_LIMITS, "prediction", "1 per minute")
    monkeypatch.setitem(server.CORE_ANONYMOUS_LIMITS, "batch", "3 per hour")
    monkeypatch.setattr(server, "MAX_PREDICTION_BATCH", 1)
    monkeypatch.setattr(server, "make_prediction", lambda *_: {"prediction": "Active"})
    item = {"smiles": "CCO", "target_protein": "AChE"}

    assert client.post("/api/predict", json=item).status_code == 200
    assert_rate_limited(client.post("/predict", json=item))
    assert client.post("/api/predict", json=[item, item]).status_code == 413
    assert client.post("/predict", json=[item]).status_code == 200


@pytest.mark.parametrize(
    ("first", "second", "unit"),
    [
        ("/api/training/train", "/tune-hyperparameters", "hour"),
        ("/api/training/tune-hyperparameters", "/train", "day"),
    ],
)
def test_training_and_tuning_share_the_anonymous_budget(client, monkeypatch, first, second, unit):
    monkeypatch.setitem(server.CORE_ANONYMOUS_LIMITS, "training", f"1 per {unit}")
    queued = []
    monkeypatch.setattr(server.executor, "submit", lambda *args: queued.append(args))
    params = {"model_name": "GaussianNB", "model_names": ["GaussianNB"], "hyperparameters": {}}

    def upload_and_prepare(headers):
        upload = client.post("/api/training/upload", data={
            "files": (io.BytesIO(b"smiles,bioactivity_class\nCCO,Active\nCCN,Inactive\n"), "example.csv"),
        }, headers=headers)
        assert upload.status_code == 200
        assert upload.headers.get("Set-Cookie")
        response = client.post("/api/training/process-data", headers=headers, json={
            "use_fingerprints": {"type": "Morgan", "radius": 2, "nbits": 8},
        })
        assert response.status_code == 200
        assert response.get_json()["summary"]["processed_shape"] == [2, 8]

        return response.get_json()["data_id"]

    def run(route, data_id, headers):
        reserve = {"data_id": data_id, "expected_task_id": None, "type": "training"}
        if route.endswith("tune-hyperparameters"):
            # Seed a successful base for the quota probe without charging a fit.
            with client.session_transaction() as browser:
                scope = (browser[server.TASK_OWNER_SESSION_KEY], browser.sid)
            base = server.modelbench.reserve(scope, reserve)
            server.modelbench.claim(scope, "training", base)
            assert server.modelbench.update(base["task_id"], status="complete",
                                           result={"GaussianNB": {"artifact_metadata": {}}})
            reserve.update(type="tuning", base_task_id=base["task_id"], model_name="GaussianNB")
        reserved = client.post("/api/training/cancel", json=reserve, headers=headers)
        assert reserved.status_code == 200, reserved.get_json()
        return client.post(route, json={**params, **reserved.get_json()}, headers=headers)

    task = run(first, upload_and_prepare({}), {})
    assert task.status_code == 202
    task_id = task.get_json()["task_id"]
    assert client.get(f"/api/training/task-status/{task_id}").get_json() == task.get_json()
    with server.app.test_client() as other:
        assert other.get(f"/api/training/task-status/{task_id}").status_code == 404
        assert other.post("/api/training/process-data", json={}).status_code == 400
    assert_rate_limited(client.post(second, json=params))

    auth = {"Authorization": "Bearer test-account"}
    for route in (first, second):
        assert run(route, upload_and_prepare(auth), auth).status_code == 202
    assert len(queued) == 3
    assert client.get(f"/task-status/{task_id}").status_code == 404


@pytest.mark.parametrize(
    ("method", "path", "expected_status", "requests_per_minute"),
    [
        ("GET", "/api/training/models-and-params", 200, 100),
        ("GET", "/get-models-and-params", 200, 100),
        ("GET", "/task-status/unknown", 404, 100),
        ("GET", "/api/training/task-status/unknown", 404, 100),
        ("GET", "/get-status", 200, 100),
        ("POST", "/upload", 400, 100),
        ("POST", "/api/training/upload", 400, 20),
        ("POST", "/process-data", 400, 100),
        ("POST", "/api/training/process-data", 400, 100),
        ("POST", "/update-session-data", 400, 100),
        ("POST", "/api/training/update-session-data", 400, 100),
        ("POST", "/reset", 200, 100),
        ("POST", "/api/training/reset", 200, 100),
        ("POST", "/api/training/cancel", 400, 100),
        ("GET", "/download-model?model_name=GaussianNB", 404, 100),
        ("GET", "/download-tuned-model?model_name=GaussianNB", 404, 100),
        ("GET", "/download-base-report?model_name=GaussianNB", 404, 100),
        ("GET", "/download-tuning-report?model_name=GaussianNB", 404, 100),
    ],
)
def test_modelbench_support_routes_have_session_and_rate_boundaries(client, method, path, expected_status, requests_per_minute):
    for _ in range(requests_per_minute):
        assert client.open(path, method=method).status_code == expected_status
    assert_rate_limited(client.open(path, method=method))
    assert client.open(path, method=method, headers={"Authorization": "Bearer test-account"}).status_code == expected_status


def test_anonymous_report_rejects_legacy_owner_only_results(client, monkeypatch):
    with client.session_transaction() as session:
        session[server.TASK_OWNER_SESSION_KEY] = "test-session-" + "x" * 32
        owner_id = session[server.TASK_OWNER_SESSION_KEY]
    task_id = "owned-session-report"
    server.tasks[task_id] = {"status": "complete", "kind": "training", "owner_id": owner_id, "result": {"GaussianNB": {"verified": True}}}
    monkeypatch.setattr(server, "generate_html_report", lambda _, name, data, _key: f"{name}: {data['verified']}")

    payload = {"type": "training", "task_id": task_id, "results": {"GaussianNB": {"verified": False}}}
    assert client.post("/api/training/update-session-data", json=payload).status_code == 404
    assert client.get(f"/download-base-report?model_name=GaussianNB&task_id={task_id}").status_code == 404
    with server.app.test_client() as other:
        assert other.post("/api/training/update-session-data", json=payload).status_code == 404

    # Legacy signed-in Flask sessions must not expose their existing reports after logout.
    with client.session_transaction() as session:
        session[server.TASK_OWNER_SESSION_KEY] = "user-" + "x" * 64
    assert client.get("/download-base-report?model_name=GaussianNB").status_code == 404


@pytest.mark.parametrize("legacy_options", [False, True])
def test_anonymous_feature_budget_counts_the_combined_width(client, monkeypatch, legacy_options):
    data = b"smiles,bioactivity_class,category\nCCO,Active,one\nCCN,Inactive,\n"
    upload = client.post("/api/training/upload", data={"files": (io.BytesIO(data), "example.csv")})
    assert upload.status_code == 200

    fingerprints = {"type": "Morgan", "radius": 2, "nbits": 8}
    physchem = {"descriptors": ["MolWt", "  "]} if legacy_options else {}
    params = {"use_one_hot": True, "one_hot_column": "category", "one_hot_drop_first": True}
    if legacy_options:
        params.update(use_fingerprints=True, fingerprints=fingerprints, use_physchem=True, physchem=physchem)
    else:
        params.update(use_fingerprints=fingerprints, use_physchem=physchem)

    # Two rows times the sum of dropped-first one-hot, fingerprint, and descriptor widths.
    width = 1 + 8 + (1 if legacy_options else 5)
    monkeypatch.setattr(server, "MAX_ANONYMOUS_FEATURE_CELLS", 2 * width)
    prepared = client.post("/api/training/process-data", json=params)
    assert prepared.status_code == 200
    assert prepared.get_json()["summary"]["processed_shape"] == [2, width]

    monkeypatch.setattr(server, "MAX_ANONYMOUS_FEATURE_CELLS", 2 * width - 1)

    def unexpected_allocation(*args, **kwargs):
        pytest.fail("Feature allocation began before checking the combined budget")

    monkeypatch.setattr(server.preprocessing, "OneHotEncoder", unexpected_allocation)
    for name in ("get_fingerprints", "calculate_descriptors"):
        monkeypatch.setattr(server, name, unexpected_allocation)
    rejected = client.post("/api/training/process-data", json=params)
    assert rejected.status_code == 413
    assert "combined features" in rejected.get_json()["error"]


def test_anonymous_modelbench_train_tune_and_evaluate(client, monkeypatch):
    # Run the real task bodies in the test process.
    monkeypatch.setattr(server.executor, "submit", lambda task, *args: task(*args))
    classes = {"Active": ("O", "=O", "Cl", "F"), "Inactive": ("N", "#N", "Br", "I")}
    rows = [
        f"{'C' * length}{suffix},{label}\n"
        for label, suffixes in classes.items()
        for suffix in suffixes
        for length in range(2, 7)
    ]
    data = ("smiles,bioactivity_class\n" + "".join(rows)).encode()
    upload = client.post("/api/training/upload", data={"files": (io.BytesIO(data), "example.csv")})
    assert upload.status_code == 200
    prepared = client.post("/api/training/process-data", json={
        "use_fingerprints": {"type": "Morgan", "radius": 2, "nbits": 8},
    })
    assert prepared.status_code == 200
    assert prepared.get_json()["summary"]["original_distribution"] == {"1": 20, "0": 20}

    model = "LogisticRegression"
    # ModelBench sends the numeric slider position. The training worker converts
    # this log-scale setting to the estimator's C value.
    training_params = {"model_names": [model], "hyperparameters": {model: {"C": 0.1}}}
    slot = {"type": "training", "data_id": prepared.get_json()["data_id"], "expected_task_id": None}

    def reserve():
        response = client.post("/api/training/cancel", json=slot)
        assert response.status_code == 200, response.get_json()
        slot["expected_task_id"] = response.get_json()["task_id"]
        return response.get_json()

    for invalid_c in ("0.1", 5):
        invalid_params = {**training_params, "hyperparameters": {model: {"C": invalid_c}}}
        rejected = client.post("/api/training/train", json={**invalid_params, **reserve()})
        assert rejected.status_code == 400
        assert "parameter C" in rejected.get_json()["error"]

    requests = [
        ("training", "/api/training/train", training_params, "/download-model"),
        ("tuning", "/api/training/tune-hyperparameters", {"model_name": model}, "/download-tuned-model"),
    ]
    for kind, endpoint, params, download in requests:
        if kind == "tuning":
            slot.update(type="tuning", model_name=model, base_task_id=slot["expected_task_id"], expected_task_id=None)
        queued = client.post(endpoint, json={**params, **reserve(), "test_size": 0.2})
        assert queued.status_code == 202
        task_id = queued.get_json()["task_id"]
        task = client.get(f"/task-status/{task_id}").get_json()
        assert task["status"] == "complete", task
        result = task["result"][model] if kind == "training" else task["result"]
        assert "accuracy" in result["metrics"]
        assert result["plots"]["cm"]
        assert client.post("/api/training/update-session-data", json={
            "type": kind, "task_id": task_id,
        }).status_code == 200
        with client.get(f"{download}?model_name={model}&task_id={task_id}") as artifact:
            assert artifact.status_code == 200
            assert "attachment" in artifact.headers["Content-Disposition"]


@pytest.mark.parametrize("path", [
    "/api/target-intelligence/study-plan",
    "/api/target-intelligence/dataset-train",
    "/api/target-intelligence/model-upload",
    "/api/target-intelligence/deploy",
    "/api/target-intelligence/training-run-execute",
    "/ModelPlayground/predict",
])
def test_workspace_and_custom_models_still_require_authentication(client, path):
    assert client.post(path, json={}).status_code == 401


def test_target_intelligence_private_upload_references_still_require_authentication(client, monkeypatch):
    monkeypatch.setattr(server, "_target_intelligence_is_public", lambda: True)
    response = client.post("/api/target-intelligence/search", json={
        "question": "Which targets are relevant?",
        "upload_ids": ["private-literature"],
    })
    assert response.status_code == 401

