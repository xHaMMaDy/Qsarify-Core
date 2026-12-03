from pathlib import Path

import pytest

from services.workspace_training_jobs import TrainingCancelled, _check_cancel, _load_training_inputs, process_training_run


class FakeTrainingStore:
    def __init__(self):
        self.run = {
            "id": "00000000-0000-0000-0000-000000000010",
            "workspace_id": "00000000-0000-0000-0000-000000000001",
            "user_id": "00000000-0000-0000-0000-000000000099",
            "dataset_ids": ["00000000-0000-0000-0000-000000000020"],
            "task_type": "classification",
            "architecture": "separate_models",
            "model_names": ["random_forest"],
            "status": "queued",
            "cancel_requested": False,
            "attempt_count": 1,
            "expires_at": None,
        }
        self.artifacts = []

    def get_training_datasets_for_run(self, dataset_ids, workspace_id, user_id):
        return self.request(
            "GET",
            "ti_training_datasets",
            params={"id": f"in.({','.join(dataset_ids)})"},
        )

    def request(self, method, path, *, params=None, payload=None):
        if path == "ti_model_artifacts" and method == "POST":
            self.artifacts = list(payload or [])
            return [{"id": f"artifact-{index}"} for index, _ in enumerate(self.artifacts, start=1)]
        if path == "ti_training_runs" and method == "GET":
            return [self.run]
        if path == "ti_training_runs" and method == "PATCH":
            if params and params.get("status") == "eq.queued" and self.run["status"] != "queued":
                return []
            self.run.update(payload or {})
            return [self.run]
        if path == "ti_training_datasets" and method == "GET":
            return [{
                "id": self.run["dataset_ids"][0],
                "workspace_target_id": "00000000-0000-0000-0000-000000000030",
                "status": "ready_for_training",
                "curated_records": [
                    {"smiles": smiles, "bioactivity_class": "Active" if index % 2 else "Inactive", "scaffold": f"scaffold-{index}"}
                    for index, smiles in enumerate(["CCO", "CCN", "CCC", "CCCl", "CCBr", "C1CCCCC1", "c1ccccc1", "COC", "CNC", "CC(=O)O"])
                ],
                "records": [],
            }]
        if path == "ti_workspace_targets" and method == "GET":
            return [{"id": "00000000-0000-0000-0000-000000000030", "target_key": "P12345", "target_snapshot": {"identifiers": {"uniprot": "P12345"}}}]
        if path == "ti_model_artifacts" and method == "POST":
            self.artifacts = [{"id": f"artifact-{index}"} for index, _ in enumerate(payload or [], start=1)]
            return self.artifacts
        raise AssertionError(f"Unexpected {method} {path} request")


class BothTrainingStore(FakeTrainingStore):
    def __init__(self):
        super().__init__()
        parent_id = self.run["id"]
        self.run.update({"architecture": "both", "dataset_ids": ["00000000-0000-0000-0000-000000000020", "00000000-0000-0000-0000-000000000021"], "execution_scope": "parent"})
        self.children = [
            {**self.run, "id": "00000000-0000-0000-0000-000000000011", "parent_run_id": parent_id, "architecture": "separate_models", "execution_scope": "separate_child"},
            {**self.run, "id": "00000000-0000-0000-0000-000000000012", "parent_run_id": parent_id, "architecture": "pooled_multitarget", "execution_scope": "pooled_child"},
        ]

    def request(self, method, path, *, params=None, payload=None):
        if path == "ti_training_runs" and method == "GET":
            if params and "parent_run_id" in params:
                return self.children
            if params and params.get("id"):
                requested = str(params["id"]).removeprefix("eq.")
                return [row for row in [self.run, *self.children] if row["id"] == requested]
            return [self.run, *self.children]
        if path == "ti_training_runs" and method == "PATCH":
            requested = str((params or {}).get("id", "")).removeprefix("eq.")
            rows = [row for row in [self.run, *self.children] if row["id"] == requested]
            if not rows or ((params or {}).get("status") == "eq.queued" and rows[0]["status"] != "queued"):
                return []
            rows[0].update(payload or {})
            return rows
        if path == "ti_training_datasets" and method == "GET":
            base = [
                {"id": self.run["dataset_ids"][0], "workspace_target_id": "00000000-0000-0000-0000-000000000030", "status": "ready_for_training"},
                {"id": self.run["dataset_ids"][1], "workspace_target_id": "00000000-0000-0000-0000-000000000031", "status": "ready_for_training"},
            ]
            rows = []
            for item in base:
                records = [{"smiles": smiles, "bioactivity_class": "Active" if index % 2 else "Inactive", "scaffold": f"{item['workspace_target_id']}-{index}"} for index, smiles in enumerate(["CCO", "CCN", "CCC", "CCCl", "CCBr", "C1CCCCC1", "c1ccccc1", "COC", "CNC", "CC(=O)O"])]
                rows.append({**item, "curated_records": records, "records": []})
            return rows
        if path == "ti_workspace_targets" and method == "GET":
            return [
                {"id": "00000000-0000-0000-0000-000000000030", "target_key": "P12345", "target_snapshot": {"identifiers": {"uniprot": "P12345"}}},
                {"id": "00000000-0000-0000-0000-000000000031", "target_key": "P54321", "target_snapshot": {"identifiers": {"uniprot": "P54321"}}},
            ]
        return super().request(method, path, params=params, payload=payload)


def test_training_job_persists_progress_and_artifact_ids(monkeypatch, tmp_path: Path):
    monkeypatch.setenv("QSARIFY_MODEL_ARTIFACT_ROOT", str(tmp_path))
    store = FakeTrainingStore()
    result = process_training_run(store.run["id"], store=store)
    assert result["status"] == "ready_for_review"
    assert store.run["progress_percent"] == 100
    assert store.run["artifact_ids"]
    assert store.artifacts


def test_training_job_rejects_pooled_run_with_one_target(monkeypatch, tmp_path: Path):
    monkeypatch.setenv("QSARIFY_MODEL_ARTIFACT_ROOT", str(tmp_path))
    store = FakeTrainingStore()
    store.run["architecture"] = "pooled_multitarget"
    try:
        process_training_run(store.run["id"], store=store)
    except ValueError as error:
        assert "at least two selected target identities" in str(error)
    else:
        raise AssertionError("Expected pooled single-target validation to fail")
    assert store.run["status"] == "failed"


def test_training_job_honors_cancellation_request():
    store = FakeTrainingStore()
    store.run["cancel_requested"] = True
    try:
        _check_cancel(store, store.run["id"])
    except TrainingCancelled:
        assert store.run["status"] == "cancelled"
    else:
        raise AssertionError("Expected cancellation request to stop the worker")


def test_both_training_persists_parent_and_child_scope_results(monkeypatch, tmp_path: Path):
    monkeypatch.setenv("QSARIFY_MODEL_ARTIFACT_ROOT", str(tmp_path))
    store = BothTrainingStore()
    result = process_training_run(store.run["id"], store=store)
    assert result["status"] == "ready_for_review"
    assert all(child["status"] == "completed" for child in store.children)
    assert {row["training_run_id"] for row in store.artifacts} == {child["id"] for child in store.children}


def test_training_reevaluates_legacy_workspace_labels_from_raw_qualifiers(monkeypatch):
    store = FakeTrainingStore()
    target_id = "00000000-0000-0000-0000-000000000030"
    dataset = {
        "id": store.run["dataset_ids"][0],
        "workspace_target_id": target_id,
        "status": "ready_for_training",
        "collection_config": {"threshold_nm": 500},
        "records": [
            {"smiles": "CCO", "standard_value": 500, "standard_relation": ">", "bioactivity_class": "Active"},
            {"smiles": "CCN", "standard_value": None, "standard_relation": "=", "bioactivity_class": "Inactive"},
            {"smiles": "CCC", "standard_value": "invalid", "bioactivity_class": "Active"},
            {"smiles": "COC", "activity_id": 9, "bioactivity_class": "Active"},
        ],
        "curated_records": [
            {"smiles": "CCO", "bioactivity_class": "Active"},
            {"smiles": "CCN", "bioactivity_class": "Inactive"},
        ],
    }
    monkeypatch.setattr(store, "get_training_datasets_for_run", lambda *_args: [dataset])
    rows, _ = _load_training_inputs(store, store.run)
    assert {row["smiles"]: (row["bioactivity_class"], row.get("pIC50")) for row in rows} == {
        "CCO": ("Inactive", None), "COC": ("Active", None),
    }


@pytest.mark.parametrize("ic50_record", [
    {"smiles": "CCO", "standard_value": 100, "standard_relation": "="},
    {"smiles": "CCN", "bioactivity_class": "Inactive"},
])
def test_training_rejects_ki_and_ic50_before_features(monkeypatch, ic50_record):
    store = FakeTrainingStore()
    first_id = store.run["dataset_ids"][0]
    store.run["dataset_ids"].append("second-dataset")
    datasets = [
        {
            "id": first_id,
            "workspace_target_id": "00000000-0000-0000-0000-000000000030",
            "status": "ready_for_training",
            "records": [{"smiles": "CCO", "standard_value": 25, "standard_relation": "=", "standard_type": "Ki"}],
        },
        {
            "id": "second-dataset",
            "workspace_target_id": "00000000-0000-0000-0000-000000000030",
            "status": "ready_for_training",
            "collection_config": {"activity_type": "IC50"},
            "records": [ic50_record],
        },
    ]
    monkeypatch.setattr(store, "get_training_datasets_for_run", lambda *_args: datasets)

    def unexpected_training(*args, **kwargs):
        pytest.fail("Feature generation received an incompatible training response")

    monkeypatch.setattr("services.workspace_training_jobs.train_workspace_dataset", unexpected_training)
    with pytest.raises(ValueError, match="incompatible activity endpoints"):
        process_training_run(store.run["id"], store=store)
    assert store.run["status"] == "failed"
    assert not store.artifacts




@pytest.mark.parametrize("include_control", [True, False])
def test_training_reconciles_mixed_evidence_across_datasets(monkeypatch, include_control):
    store = FakeTrainingStore()
    store.run["dataset_ids"].append("class-only")
    datasets = [
        {
            "id": dataset_id,
            "workspace_target_id": "00000000-0000-0000-0000-000000000030",
            "status": "ready_for_training",
            "collection_config": {"activity_type": "Ki"},
            "records": records,
        }
        for dataset_id, records in zip(store.run["dataset_ids"], [
            [{"smiles": "CCO", "standard_value": 25, "standard_relation": "=", "standard_type": "Ki"}],
            [{"smiles": "C(C)O", "bioactivity_class": "Inactive"}],
        ])
    ]
    if include_control:
        datasets[1]["records"].append({"smiles": "CCN", "bioactivity_class": "Active"})
    monkeypatch.setattr(store, "get_training_datasets_for_run", lambda *_args: datasets)

    def train(records, **kwargs):
        assert include_control
        assert [(row["smiles"], row["bioactivity_class"]) for row in records] == [("CCN", "Active")]
        return {"task_type": kwargs["task_type"], "architecture": kwargs["architecture"], "candidates": {}}

    monkeypatch.setattr("services.workspace_training_jobs.train_workspace_dataset", train)
    if include_control:
        assert process_training_run(store.run["id"], store=store)["status"] == "ready_for_review"
    else:
        with pytest.raises(ValueError, match="no training records"):
            process_training_run(store.run["id"], store=store)
        assert store.run["status"] == "failed"
        assert not store.artifacts
    audit = store.run["result_summary"]["activity_curation"]
    assert audit["conflicting_duplicate_groups"] == 1
    assert audit["conflicting_duplicate_rows"] == 2

def test_study_curation_preparation_and_training_group_by_owning_target(monkeypatch):
    import app as qsarify_app

    monkeypatch.setattr(qsarify_app, "SUPABASE_URL", "")
    store = FakeTrainingStore()
    target_id = "00000000-0000-0000-0000-000000000030"
    records = [
        {"smiles": "CCO", "uniprot_id": "P12345", "standard_value": 25, "standard_relation": "="},
        {"smiles": "C(C)O", "bioactivity_class": "Inactive"},
        {"smiles": "CCN", "activity_id": 99, "bioactivity_class": "Active"},
    ]
    with qsarify_app.app.test_client() as client:
        response = client.post("/api/target-intelligence/dataset-curate", json={
            "workspace_target_id": target_id, "records": records,
        })
        assert response.status_code == 200
        curation = response.get_json()
        assert curation["summary"]["conflicting_duplicate_groups"] == 1
        assert curation["summary"]["conflicting_duplicate_rows"] == 2
        assert [
            (row["smiles"], row["bioactivity_class"], row["workspace_target_id"], row["activity_id"])
            for row in curation["records"]
        ] == [("CCN", "Active", target_id, 99)]
        prepared = client.post("/api/target-intelligence/dataset-prepare", json={"records": curation["records"]})
        assert prepared.status_code == 200
        assert prepared.get_json()["summary"]["label_counts"] == {"1": 1}

    dataset = {
        "id": store.run["dataset_ids"][0], "workspace_target_id": target_id, "status": "ready_for_training",
        "records": records, "curated_records": curation["records"],
    }
    monkeypatch.setattr(store, "get_training_datasets_for_run", lambda *_args: [dataset])
    rows, audit = _load_training_inputs(store, store.run)
    assert [(row["smiles"], row["bioactivity_class"], row["workspace_target_id"]) for row in rows] == [
        ("CCN", "Active", target_id),
    ]
    assert audit["conflicting_duplicate_groups"] == 1
    assert audit["conflicting_duplicate_rows"] == 2
