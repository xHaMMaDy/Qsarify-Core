import importlib
import json

from services.workspace_collection_jobs import process_collection_job


class FakeStore:
    def __init__(self, *, cancel=False):
        self.cancel = cancel
        self.updates = []
        self.events = []
        self.datasets = []
        self.job = {
            "id": "job-1",
            "workspace_id": "workspace-1",
            "workspace_target_id": "target-1",
            "user_id": "user-1",
            "status": "queued",
            "cancel_requested": False,
            "requested_config": {"activity_type": "IC50", "threshold_nm": 10000},
        }

    def request(self, method, path, *, params=None, payload=None):
        if method == "PATCH" and path == "ti_collection_jobs":
            if payload.get("status") == "validating" and self.job["status"] == "queued":
                self.job.update(payload)
                self.updates.append(payload)
                return [self.job.copy()]
            if payload.get("status") == "validating":
                return []
            self.job.update(payload)
            self.updates.append(payload)
            return [self.job.copy()]
        if method == "GET" and path == "ti_collection_jobs":
            if params and params.get("select") == "status,cancel_requested":
                return [{"status": self.job["status"], "cancel_requested": self.cancel}]
            return [self.job.copy()]
        if method == "GET" and path == "ti_workspace_targets":
            return [{
                "id": "target-1",
                "workspace_id": "workspace-1",
                "user_id": "user-1",
                "report_id": "report-1",
                "target_snapshot": {"identifiers": {"uniprot": "P12345"}},
            }]
        if method == "GET" and path == "ti_training_datasets":
            return []
        if method == "POST" and path == "ti_job_events":
            self.events.append(payload)
            return [{"id": "event-1"}]
        if method == "POST" and path == "ti_training_datasets":
            self.datasets.append(payload)
            return [{"id": "dataset-1", "dataset_version": payload["dataset_version"]}]
        raise AssertionError(f"Unexpected store call: {method} {path} {params} {payload}")


def test_collection_stream_curates_groups_and_job_keeps_six_raw_rows(monkeypatch):
    app = importlib.import_module("app")
    measurements = [
        ("CCO", ">", 10000), ("CCN", "<=", 10000), ("CCC", "=", 100),
        ("CCC", ">", 10000), ("COC", "=", None), ("CCCl", "=", 0),
    ]
    activities = [
        {"activity_id": i, "molecule_chembl_id": smiles, "standard_value": value,
         "standard_units": "nM", "relation": relation, "standard_type": "IC50"}
        for i, (smiles, relation, value) in enumerate(measurements, 1)
    ]
    molecules = {smiles: {"molecule_structures": {"canonical_smiles": smiles}} for smiles, _, _ in measurements}
    molecules["CCO"]["molecule_properties"] = {"mw_freebase": "46"}
    monkeypatch.setattr(app, "get_target", lambda _uniprot: {"target_chembl_id": "CHEMBL-T1", "pref_name": "Synthetic target"})
    monkeypatch.setattr(app, "get_all_bioactivities", lambda *_args: iter([activities]))
    monkeypatch.setattr(app, "get_all_molecules_concurrently", lambda *_args: iter([molecules]))

    with app.app.test_client() as client:
        response = client.get("/api/chembl-data-stream?uniprot_id=P12345&activity_type=IC50&threshold=10000")
        assert response.status_code == 200
        payload = json.loads(response.get_data(as_text=True).strip().split("\n\n")[-1].removeprefix("data: "))
    assert payload["type"] == "result"
    assert [(row["smiles"], row["bioactivity_class"], row["pIC50"]) for row in payload["data"]] == [
        ("CCO", "Inactive", None), ("CCN", "Active", None),
    ]
    assert payload["summary"]["input_rows"] == 6
    assert payload["summary"]["conflicting_duplicate_groups"] == 1
    assert payload["summary"]["exclusion_counts"]["missing_activity"] == 1
    assert payload["summary"]["exclusion_counts"]["non_positive_activity"] == 1
    assert payload["data"][0]["activity_measurements"][0]["standard_type"] == "IC50"
    assert payload["data"][0]["MW"] == 46

    store = FakeStore()
    result = process_collection_job("job-1", store=store)

    assert result["status"] == "completed"
    assert len(store.datasets) == 1
    assert store.datasets[0]["record_count"] == 6
    assert len(store.datasets[0]["content_sha256"]) == 64
    record = store.datasets[0]["records"][0]
    assert record["standard_value"] == 10000
    assert record["standard_relation"] == ">"
    assert record["relation"] == ">"
    assert record["bioactivity_class"] == "Inactive"
    assert record["pIC50"] is None
    assert store.datasets[0]["collection_config"]["qualifier_policy"] == "directional_bounds_v1"
    assert store.datasets[0]["collection_config"]["aggregation_policy"]
    assert [row["bioactivity_class"] for row in store.datasets[0]["records"]][-2:] == [None, None]
    assert store.datasets[0]["source_snapshot"]["report_id"] == "report-1"
    assert any(event["event_type"] == "completed" for event in store.events)


def test_collection_job_stops_at_safe_cancellation_boundary(monkeypatch):
    app = importlib.import_module("app")
    monkeypatch.setattr(app, "get_target", lambda _uniprot: {"target_chembl_id": "CHEMBL-T1"})
    store = FakeStore(cancel=True)

    result = process_collection_job("job-1", store=store)

    assert result["status"] == "cancelled"
    assert store.datasets == []
    assert store.job["status"] == "cancelled"


def test_non_claimed_collection_job_is_not_duplicated():
    store = FakeStore()
    store.job["status"] = "completed"

    result = process_collection_job("job-1", store=store)

    assert result["status"] == "completed"
    assert store.updates == []
    assert store.datasets == []
