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
