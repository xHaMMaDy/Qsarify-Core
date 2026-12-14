import io
import json
import uuid
import zipfile

import app as qsarify_app
import pytest


class FakeStore:
    def __init__(self, deployment):
        self.deployment = deployment

    def request(self, method, path, *, params=None, payload=None):
        if method == "GET" and path == "ti_model_deployments":
            if self.deployment and self.deployment.get("allow_public_download") is True and params and params.get("id") == f"eq.{self.deployment['id']}" and params.get("allow_public_download") == "eq.true":
                return [self.deployment]
            return []
        if method == "GET" and path == "ti_model_artifacts":
            if self.deployment and params and params.get("id") == f"eq.{self.deployment['artifact_id']}":
                return [{"id": self.deployment["artifact_id"], "user_id": self.deployment["user_id"], "artifact_path": "fixture.joblib", "status": "deployed", "manifest": self.deployment.get("manifest")}]
            return []
        raise AssertionError(f"Unexpected {method} {path}")


def test_public_artifact_route_fails_closed_without_internal_token(monkeypatch):
    deployment_id = str(uuid.uuid4())
    monkeypatch.setenv("QSARIFY_PUBLIC_INTERNAL_TOKEN", "public-fixture-token")
    with qsarify_app.app.test_request_context(f"/api/target-intelligence/public-artifact-download?deployment_id={deployment_id}"):
        response = qsarify_app.target_intelligence_public_artifact_download()
    assert response[1] == 404
    assert response[0].get_json()["code"] == "public_artifact_not_found"


def test_public_artifact_route_serves_only_an_enabled_model(monkeypatch, tmp_path):
    deployment_id = str(uuid.uuid4())
    artifact_id = str(uuid.uuid4())
    owner_id = str(uuid.uuid4())
    artifact = tmp_path / "fixture.joblib"
    artifact.write_bytes(b"public-fixture-model")
    monkeypatch.setenv("QSARIFY_PUBLIC_INTERNAL_TOKEN", "public-fixture-token")
    monkeypatch.setattr(qsarify_app, "_workspace_store", lambda: FakeStore({"id": deployment_id, "artifact_id": artifact_id, "user_id": owner_id, "allow_public_download": True}))
    monkeypatch.setattr(qsarify_app, "_workspace_artifact_path", lambda _relative: artifact)
    response = qsarify_app.app.test_client().get(f"/api/target-intelligence/public-artifact-download?deployment_id={deployment_id}&kind=model", headers={"X-QSARIFY-Public-Token": "public-fixture-token"})
    assert response.status_code == 200
    assert response.data == b"public-fixture-model"


def test_public_artifact_route_requires_owner_enabled_policy(monkeypatch):
    deployment_id = str(uuid.uuid4())
    monkeypatch.setenv("QSARIFY_PUBLIC_INTERNAL_TOKEN", "public-fixture-token")
    monkeypatch.setattr(qsarify_app, "_workspace_store", lambda: FakeStore({"id": deployment_id}))
    with qsarify_app.app.test_request_context(f"/api/target-intelligence/public-artifact-download?deployment_id={deployment_id}", headers={"X-QSARIFY-Public-Token": "public-fixture-token"}):
        response = qsarify_app.target_intelligence_public_artifact_download()
    assert response[1] == 404
    assert response[0].get_json()["code"] == "public_artifact_not_found"


@pytest.mark.parametrize("registration", ["complete", "absent", "incomplete"])
def test_public_downloads_omit_private_rows_and_split_assignments(monkeypatch, tmp_path, registration):
    deployment_id = str(uuid.uuid4())
    artifact = tmp_path / "fixture.joblib"
    artifact.write_bytes(b"public-fixture-model")
    assignments = [{"record_index": 0, "scaffold_group": 1, "partition": "fitted"}]
    summary = {
        "model_sha256": "example-model-digest",
        "fitted_reference": {"target_counts": {"A": 1}},
        "scaffold_split": {"seed": 13},
        "public_note": "retain this metadata",
    }
    private_manifest = {
        **summary,
        "fitted_reference_rows": [{"curated_smiles": "CCO"}],
        "split_assignments": assignments,
        "manifest_sha256": "private-file-digest",
    }
    artifact.with_suffix(".joblib.manifest.json").write_text(json.dumps(private_manifest), encoding="utf-8")
    if registration == "complete":
        registered_manifest = {
            **summary,
            "manifest_sha256": "private-file-digest",
            "split_assignments": assignments,
        }
        expected_public = summary
    elif registration == "absent":
        registered_manifest = None
        expected_public = {key: value for key, value in private_manifest.items() if key not in {"manifest_sha256", "fitted_reference_rows", "split_assignments"}}
    else:
        registered_manifest = {
            "model_sha256": summary["model_sha256"],
            "public_note": summary["public_note"],
        }
        expected_public = {key: value for key, value in private_manifest.items() if key not in {"manifest_sha256", "fitted_reference_rows", "split_assignments"}}
    store = FakeStore({
        "id": deployment_id, "artifact_id": str(uuid.uuid4()), "user_id": str(uuid.uuid4()),
        "allow_public_download": True, "manifest": registered_manifest,
    })
    monkeypatch.setenv("QSARIFY_PUBLIC_INTERNAL_TOKEN", "public-fixture-token")
    monkeypatch.setattr(qsarify_app, "_workspace_store", lambda: store)
    monkeypatch.setattr(qsarify_app, "_workspace_artifact_path", lambda _relative: artifact)
    endpoint = f"/api/target-intelligence/public-artifact-download?deployment_id={deployment_id}"
    headers = {"X-QSARIFY-Public-Token": "public-fixture-token"}
    with qsarify_app.app.test_client() as client:
        response = client.get(endpoint + "&kind=manifest", headers=headers)
        assert response.status_code == 200
        assert response.get_json() == expected_public
        assert "split_assignments" not in response.get_json()
        assert "fitted_reference_rows" not in response.get_json()
        response = client.get(endpoint + "&kind=bundle", headers=headers)
        assert response.status_code == 200
        with zipfile.ZipFile(io.BytesIO(response.data)) as bundle:
            assert json.loads(bundle.read("fixture.joblib.manifest.json")) == expected_public
            assert "split_assignments" not in json.loads(bundle.read("fixture.joblib.manifest.json"))
            assert "fitted_reference_rows" not in json.loads(bundle.read("fixture.joblib.manifest.json"))
        response.close()


class PublicationStore:
    def __init__(self):
        self.root = dict(id="root", user_id="owner", workspace_id="study", parent_run_id=None,
                         architecture="both", execution_scope="parent", status="ready_for_review",
                         attempt_count=2, task_type="classification", dataset_ids=["d1", "d2"],
                         model_names=["random_forest"], artifact_ids=["A", "B"], cancel_requested=False,
                         expires_at="2099-01-01T00:00:00Z")
        self.children = [
            dict(self.root, id=name, execution_scope=scope, architecture=architecture,
                 parent_run_id="root", status="completed", artifact_ids=[])
            for name, scope, architecture in (("s", "separate_child", "separate_models"),
                                               ("p", "pooled_child", "pooled_multitarget"))
        ]
        self.artifact = dict(id="A", user_id="owner", workspace_id="study", dataset_id="d1", training_run_id="s",
                             workspace_target_id="target", task_type="classification", architecture="separate_models",
                             model_family="random_forest", status="approved", model_card={"training_run_id": "root",
                                                                                         "attempt_count": 2})

    def request(self, method, path, *, params):
        assert method == "GET"
        if path == "ti_model_artifacts":
            assert {"training_run_id", "workspace_target_id", "model_card"} <= set(params["select"].split(","))
            return [self.artifact]
        assert path == "ti_training_runs"
        if "parent_run_id" in params:
            return self.children
        return [row for row in [self.root, *self.children] if params["id"] == "eq." + row["id"]]


@pytest.fixture
def publication(monkeypatch, tmp_path):
    store = PublicationStore()
    monkeypatch.setattr(qsarify_app, "_workspace_store", lambda: store)
    monkeypatch.setattr(qsarify_app, "_verify_token", lambda token: {
        "sub": token, "iss": qsarify_app.SUPABASE_URL + "/auth/v1",
    })
    monkeypatch.setattr(qsarify_app, "RUNTIME_DIR", str(tmp_path))
    monkeypatch.setenv("QSARIFY_PUBLIC_INTERNAL_TOKEN", "fixture-admin")
    qsarify_app.limiter.reset()
    yield qsarify_app.app.test_client(), store
    qsarify_app.limiter.reset()


@pytest.mark.parametrize("kind", ["model", "manifest", "bundle"])
def test_private_download_requires_authorization_and_publication(publication, tmp_path, monkeypatch, kind):
    client, store = publication
    path = tmp_path / "published.joblib"
    path.write_bytes(b"old-model")
    path.with_suffix(".joblib.manifest.json").write_bytes(b'{"private":true}')
    reads = []
    monkeypatch.setattr(qsarify_app, "_workspace_artifact_path", lambda row: reads.append(row["id"]) or path)

    def get(user="owner", admin=False, **params):
        headers = {"Authorization": "Bearer " + user}
        if admin:
            headers["X-QSARIFY-Admin-Authorized"] = "fixture-admin"
        return client.get("/api/target-intelligence/artifact-download", headers=headers, query_string={
            "workspace_id": "study", "kind": kind, "artifact_id": store.artifact["id"], **params,
        })

    assert get("other").status_code == 404
    assert get(workspace_id="foreign").status_code == 404
    assert get(artifact_id="missing").status_code == 404
    for row, changes in [
        (store.root, {"status": "failed"}), (store.root, {"cancel_requested": True}),
        (store.root, {"attempt_count": 3}), (store.root, {"artifact_ids": ["B"]}),
        (store.children[0], {"status": "training"}), (store.children[0], {"workspace_id": "foreign"}),
        (store.artifact, {"training_run_id": "orphan"}), (store.artifact, {"workspace_target_id": None}),
    ]:
        original = row.copy()
        row.update(changes)
        assert get().status_code == 404
        row.update(original)
    assert reads == []
    for user in ("owner", "admin"):
        with get(user, admin=user == "admin") as response:
            assert response.status_code == 200 and response.headers["Cache-Control"] == "private, no-store"
            if kind == "bundle":
                with zipfile.ZipFile(io.BytesIO(response.data)) as bundle:
                    assert bundle.read(path.name) == b"old-model"
                    assert json.loads(bundle.read(path.name + ".manifest.json")) == {"private": True}
            elif kind == "model":
                assert response.data == b"old-model"
            else:
                assert response.json == {"private": True}
    store.artifact.update(id="B", training_run_id="p", architecture="pooled_multitarget", workspace_target_id=None)
    with get() as response:
        assert response.status_code == 200
    assert reads == ["A", "A", "B"]
    # Older single publications may have no attempt marker on the card.
    store.root.update(architecture="pooled_multitarget", execution_scope="single")
    store.artifact.update(training_run_id="root", model_card={"training_run_id": "root"})
    with get() as response:
        assert response.status_code == 200
    store.root.update(status="failed")
    assert get("admin", admin=True).status_code == 404
    assert reads == ["A", "A", "B", "B"]


def test_deployment_checks_publication_before_references_and_worker(publication, monkeypatch, tmp_path):
    client, store = publication
    path = tmp_path / "published.joblib"
    path.write_bytes(b"approved")
    calls = []
    monkeypatch.setattr(qsarify_app, "_workspace_artifact_path", lambda row: calls.append("path") or path)
    monkeypatch.setattr(qsarify_app, "load_workspace_fitted_references", lambda *_: calls.append("references"))
    monkeypatch.setattr(qsarify_app, "validate_workspace_artifact", lambda **_: calls.append("worker") or {"ok": True})

    def deploy(user="owner"):
        return client.post("/api/target-intelligence/deploy", headers={"Authorization": "Bearer " + user},
                           json=dict(confirm_deployment=True, artifact_id="A", workspace_id="study"))

    assert deploy("other").status_code == 409
    store.root.update(artifact_ids=["B"])
    assert deploy().status_code == 409
    store.root.update(artifact_ids=["A"])
    store.artifact.update(status="trained")
    assert deploy().status_code == 409
    assert not calls
    store.artifact.update(status="approved")
    response = deploy()
    assert response.status_code == 200 and response.json["artifact_id"] == "A"
    assert response.json["workspace_id"] == "study" and response.json["model_family"] == "random_forest"
    assert calls == ["path", "references", "worker"]

    def missing(*_):
        raise qsarify_app.WorkspaceReferenceUnavailable("missing")

    monkeypatch.setattr(qsarify_app, "load_workspace_fitted_references", missing)
    assert deploy().json["code"] == "fitted_reference_unavailable"
    assert calls[-1] == "path"


@pytest.mark.parametrize("queue", ["0", "1"])
def test_execute_requires_exact_queued_attempt_in_both_modes(publication, monkeypatch, queue):
    client, store = publication
    monkeypatch.setenv("QSARIFY_QUEUE_WORKERS", queue)
    dispatched = []
    monkeypatch.setattr(qsarify_app, "start_training_run", lambda run_id, expected_attempt:
                        dispatched.append((run_id, expected_attempt)) or {"id": run_id, "status": "queued"})
    for row in [store.root, *store.children]:
        row.update(status="queued", artifact_ids=[])

    def run(**params):
        return client.post("/api/target-intelligence/training-run-execute", headers={"Authorization": "Bearer owner"},
                           json={"run_id": "root", "workspace_id": "study", "attempt_count": 2,
                                 "confirm_training": True, **params})

    assert run(workspace_id="other").status_code == 404
    assert run(attempt_count=True).status_code == 400
    assert run(attempt_count=1).status_code == 409
    assert run(run_id="s").status_code == 409
    for row, changes in [
        (store.root, {"status": "failed"}), (store.root, {"cancel_requested": True}),
        (store.root, {"expires_at": "2020-01-01T00:00:00Z"}), (store.root, {"user_id": "other"}),
        (store.children[0], {"attempt_count": 1}), (store.children[0], {"dataset_ids": ["other"]}),
        (store.children[1], {"expires_at": None}), (store.children[1], {"cancel_requested": True}),
        (store.children[1], {"model_names": ["other"]}), (store.children[1], {"execution_scope": "separate_child"}),
    ]:
        qsarify_app.limiter.reset()
        original = row.copy()
        row.update(changes)
        assert run().status_code == (404 if "user_id" in changes else 409)
        row.update(original)
    assert not dispatched
    assert run().status_code == 202
    store.root.update(architecture="separate_models", execution_scope="single")
    assert run().status_code == 202
    assert dispatched == ([] if queue == "1" else [("root", 2)] * 2)
