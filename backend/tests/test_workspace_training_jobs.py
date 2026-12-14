import json
from copy import deepcopy
from pathlib import Path

import pytest

from services.workspace_training import load_workspace_fitted_references
from services.workspace_training_jobs import (
    _load_training_inputs, process_pending_training_runs, process_training_run, published_artifact_root,
)


def _records():
    smiles = ["CCO", "CCN", "C1CCCCC1", "CC1CCCCC1", "c1ccccc1", "Cc1ccccc1",
              "C1CCCC1", "CC1CCCC1", "C1CC1", "CC1CC1"]
    return [{"smiles": value, "bioactivity_class": "Active" if index % 2 else "Inactive"}
            for index, value in enumerate(smiles)]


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
            "attempt_count": 1, "execution_scope": "single", "parent_run_id": None, "artifact_ids": [],
            "expires_at": "2099-01-01T00:00:00+00:00",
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
            self.artifacts.extend(deepcopy(payload))
            return deepcopy(payload)
        if path == "ti_training_runs":
            def matches(row):
                for key, condition in (params or {}).items():
                    if key in {"order", "limit"}:
                        continue
                    value = row.get(key)
                    if condition == "is.null":
                        if value is not None:
                            return False
                    elif condition.startswith("in.("):
                        if value not in condition[4:-1].split(","):
                            return False
                    elif condition.startswith("gt."):
                        if not value or value <= condition[3:]:
                            return False
                    elif condition != f"eq.{str(value).lower() if isinstance(value, bool) else value}":
                        return False
                return True
            rows = [row for row in [self.run, *getattr(self, "children", []), *getattr(self, "later", [])] if matches(row)]
            if params and "limit" in params:
                rows = rows[:int(params["limit"])]
            if method == "PATCH":
                for row in rows:
                    row.update(deepcopy(payload))
            return deepcopy(rows)
        if path == "ti_training_datasets" and method == "GET":
            return [{
                "id": self.run["dataset_ids"][0],
                "workspace_target_id": "00000000-0000-0000-0000-000000000030",
                "status": "ready_for_training",
                "curated_records": _records(),
                "records": [],
            }]
        if path == "ti_workspace_targets" and method == "GET":
            return [{"id": "00000000-0000-0000-0000-000000000030", "target_key": "P12345", "target_snapshot": {"identifiers": {"uniprot": "P12345"}}}]
        raise AssertionError(f"Unexpected {method} {path} request")


class BothTrainingStore(FakeTrainingStore):
    def __init__(self):
        super().__init__()
        self.run.update({"architecture": "both", "dataset_ids": ["00000000-0000-0000-0000-000000000020", "00000000-0000-0000-0000-000000000021"], "execution_scope": "parent"})

    @property
    def children(self):
        # Snapshot the final fixture configuration after the test selects its task.
        if not hasattr(self, "_children"):
            self._children = self._make_children()
        return self._children

    def _make_children(self):
        parent_id = self.run["id"]
        return [
            {**self.run, "id": "00000000-0000-0000-0000-000000000011", "parent_run_id": parent_id, "architecture": "separate_models", "execution_scope": "separate_child"},
            {**self.run, "id": "00000000-0000-0000-0000-000000000012", "parent_run_id": parent_id, "architecture": "pooled_multitarget", "execution_scope": "pooled_child"},
        ]

    def request(self, method, path, *, params=None, payload=None):
        if path == "ti_training_datasets" and method == "GET":
            base = [
                {"id": self.run["dataset_ids"][0], "workspace_target_id": "00000000-0000-0000-0000-000000000030", "status": "ready_for_training"},
                {"id": self.run["dataset_ids"][1], "workspace_target_id": "00000000-0000-0000-0000-000000000031", "status": "ready_for_training"},
            ]
            return [{**item, "curated_records": _records(), "records": []} for item in base]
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
    artifact, = store.artifacts
    assert "fitted_reference_rows" not in artifact["manifest"]
    references = load_workspace_fitted_references(Path(artifact["artifact_path"]), artifact)
    assert references.target_counts == {"P12345": artifact["model_card"]["train_records"]}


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
    assert process_training_run(store.run["id"], store=store)["status"] == "cancelled"
    assert store.run["status"] == "cancelled"


def test_both_training_persists_parent_and_child_scope_results(monkeypatch, tmp_path: Path):
    monkeypatch.setenv("QSARIFY_MODEL_ARTIFACT_ROOT", str(tmp_path))
    store = BothTrainingStore()
    result = process_training_run(store.run["id"], store=store)
    assert result["status"] == "ready_for_review"
    assert all(child["status"] == "completed" for child in store.children)
    assert {row["training_run_id"] for row in store.artifacts} == {child["id"] for child in store.children}


@pytest.mark.parametrize("stored_field", ["records", "curated_records"])
@pytest.mark.parametrize("task", ["classification", "regression"])
def test_job_rejects_conflicting_scaffold_before_duplicate_reconciliation(monkeypatch, stored_field, task):
    from services import workspace_training_jobs
    from services.workspace_preparation import prepare_workspace_dataset

    store = FakeTrainingStore()
    store.run["task_type"] = task
    dataset, = store.get_training_datasets_for_run(store.run["dataset_ids"], "", "")
    # The second agreeing source would disappear when selecting the representative.
    rows = [
        {"smiles": "CCN", "scaffold": "__acyclic__", "standard_value": 100, "standard_relation": "="},
        {"smiles": "CC[NH3+].[Cl-]", "scaffold": "y", "standard_value": 200, "standard_relation": "="},
    ]
    dataset[stored_field] = rows
    monkeypatch.setattr(store, "get_training_datasets_for_run", lambda *_: [dataset])
    monkeypatch.setattr(workspace_training_jobs, "train_workspace_dataset",
                        lambda *args, **kwargs: pytest.fail("Conflicting scaffold reached fitting"))
    error = "Record 2: Scaffold mismatch.*CCN.*__acyclic__.*'y'"
    with pytest.raises(ValueError, match=error):
        prepare_workspace_dataset(rows, task_type=task)
    with pytest.raises(ValueError, match=f"Dataset {dataset['id']}: {error}"):
        process_training_run(store.run["id"], store=store)
    assert store.run["status"] == "failed"
    assert "Scaffold mismatch" in store.run["last_error"]
    assert store.artifacts == []


@pytest.mark.parametrize("task", ["classification", "regression"])
def test_job_sidecar_uses_curated_groups_for_pooled_targets_and_repeated_responses(monkeypatch, tmp_path, task):
    from services.workspace_preparation import prepare_workspace_dataset

    monkeypatch.setenv("QSARIFY_MODEL_ARTIFACT_ROOT", str(tmp_path))
    pooled = task == "classification"
    family = "logistic_regression" if pooled else "linear_regression"
    store = BothTrainingStore() if pooled else FakeTrainingStore()
    store.run.update(task_type=task, architecture="pooled_multitarget" if pooled else "separate_models",
                     model_names=[family], execution_scope="single")
    datasets = store.get_training_datasets_for_run(store.run["dataset_ids"], "", "")
    if pooled:
        for dataset, values in zip(datasets, [
            [("CCO", 100), ("CCN", 20000), ("c1ccccc1", 20000), ("Cc1ccccc1", 100)],
            [("OCC", 100), ("CC[NH3+].[Cl-]", 20000)],
        ], strict=True):
            dataset["records"] = [
                {"smiles": smiles, "standard_value": value, "standard_relation": "=",
                 "scaffold": "c1ccccc1" if "1" in smiles else "__acyclic__"}
                for smiles, value in values
            ]
    else:
        datasets[0]["curated_records"] = [
            {"smiles": "CCN", "pIC50": 6, "scaffold": "__acyclic__"},
            {"smiles": "CC[NH3+].[Cl-]", "pIC50": 5},
            {"smiles": "c1ccccc1", "pIC50": 7},
        ]
    monkeypatch.setattr(store, "get_training_datasets_for_run", lambda *_: datasets)
    inputs, _ = _load_training_inputs(store, store.run)
    expected_parents = ["CCO", "CCN", "c1ccccc1", "Cc1ccccc1", "CCO", "CCN"] if pooled else ["CCN", "CCN", "c1ccccc1"]
    assert [row["curated_smiles"] for row in inputs] == expected_parents
    if not pooled:
        assert [row["pIC50"] for row in inputs] == [6, 5, 7]
    sources = [
        {**row, "workspace_target_id": dataset["workspace_target_id"]}
        for dataset in datasets for row in dataset["records"] or dataset["curated_records"]
    ]
    prepared = prepare_workspace_dataset(sources, task_type=task, pooled=pooled)
    expected_groups = ["__acyclic__" if parent in ("CCN", "CCO") else "c1ccccc1" for parent in expected_parents]
    assert [row["scaffold"] for row in prepared["prepared_records"]] == expected_groups
    assert process_training_run(store.run["id"], store=store)["status"] == "ready_for_review"
    artifact, = store.artifacts
    assert "split_assignments" not in artifact["manifest"]
    manifest = json.loads(Path(artifact["artifact_path"] + ".manifest.json").read_bytes())
    assert manifest["scaffold_split"]["seed"] == 13
    assignments = manifest["split_assignments"]
    assert len(assignments) == len(inputs)
    for i, group in enumerate(expected_groups):
        assert assignments[i] == {"record_index": i, "scaffold_group": int(group != "__acyclic__"),
                                  "partition": "fitted" if group == "__acyclic__" else "test"}
    fitted = manifest["fitted_reference_rows"]
    assert [row["curated_smiles"] for row in fitted] == (["CCO", "CCN"] * 2 if pooled else ["CCN"] * 2)
    assert len({row["row_id"] for row in fitted}) == len(fitted)
    assert {row["scaffold"] for row in fitted} == {"__acyclic__"}


@pytest.mark.parametrize("task_type", ["classification", "regression"])
def test_training_reevaluates_legacy_workspace_labels_from_raw_qualifiers(monkeypatch, task_type):
    from services.workspace_training import _features

    store = FakeTrainingStore()
    store.run["task_type"] = task_type
    target_id = "00000000-0000-0000-0000-000000000030"
    dataset = {
        "id": store.run["dataset_ids"][0],
        "workspace_target_id": target_id,
        "status": "ready_for_training",
        "collection_config": {"threshold_nm": 500},
        "records": [
            {"smiles": "CCO", "standard_value": 500, "standard_relation": ">", "bioactivity_class": "Active"},
            {"smiles": "CCN", "standard_value": None, "standard_relation": "=", "bioactivity_class": "Inactive"},
            {"smiles": "CCC", "standard_value": "inf", "bioactivity_class": "Inactive"},
            {"smiles": "COC", "activity_id": 9, "bioactivity_class": "Active"},
            {"smiles": "CCCl", "standard_value": 0, "bioactivity_class": "Inactive"},
            {"smiles": "CCBr", "standard_value": 550, "standard_relation": ">=", "bioactivity_class": "Active"},
            {"smiles": "CCF", "standard_value": 750, "standard_relation": "=", "bioactivity_class": "Active"},
        ],
        "curated_records": [
            {"smiles": "CCO", "bioactivity_class": "Active"},
            {"smiles": "CCN", "bioactivity_class": "Inactive"},
        ],
    }
    monkeypatch.setattr(store, "get_training_datasets_for_run", lambda *_args: [dataset])
    rows, audit = _load_training_inputs(store, store.run)
    assert {row["smiles"]: (row["bioactivity_class"], row.get("pIC50")) for row in rows} == {
        "CCO": ("Inactive", None), "COC": ("Active", None), "CCBr": ("Inactive", None),
        "CCF": ("Inactive", pytest.approx(6.1249387366)),
    }
    assert audit["activity_threshold_nm"] == 500
    assert audit["invalid_activity_rows"] == 3
    _, labels, _, _, _ = _features(rows, pooled=False, task_type=task_type)
    if task_type == "regression":
        assert labels == pytest.approx([6.1249387366])
    else:
        assert sorted(labels) == [0, 0, 0, 1]


@pytest.mark.parametrize("task_type", ["classification", "regression"])
@pytest.mark.parametrize("ic50_record", [
    {"smiles": "CCO", "standard_value": 100, "standard_relation": "="},
    {"smiles": "CCN", "bioactivity_class": "Inactive"},
])
def test_training_rejects_ki_and_ic50_before_features(monkeypatch, ic50_record, task_type):
    store = FakeTrainingStore()
    store.run["task_type"] = task_type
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
        return {"task_type": kwargs["task_type"], "architecture": kwargs["architecture"], "candidates": {"random_forest": {"artifact_path": "mock.joblib"}}}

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


@pytest.mark.parametrize("reverse", [False, True])
def test_study_regression_conflict_is_excluded_before_preparation_and_training(monkeypatch, reverse):
    import app as qsarify_app
    from services.workspace_preparation import prepare_workspace_dataset
    from services.workspace_training import _features

    monkeypatch.setattr(qsarify_app, "SUPABASE_URL", "")
    store = FakeTrainingStore()
    store.run["task_type"] = "regression"
    target_id = "00000000-0000-0000-0000-000000000030"
    records = [
        {"smiles": "CCO", "standard_value": 100, "standard_relation": "="},
        {"smiles": "OCC", "bioactivity_class": "Inactive"},
        {"smiles": "OCC", "pIC50": 5.5},
        {"smiles": "CCN", "pIC50": 6.0},
    ]
    if reverse:
        records.reverse()
    with qsarify_app.app.test_client() as client:
        response = client.post("/api/target-intelligence/dataset-curate", json={
            "workspace_target_id": target_id, "records": records,
        })
        assert response.status_code == 200
        curation = response.get_json()
        prepared = client.post("/api/target-intelligence/dataset-prepare", json={
            "records": curation["records"], "task_type": "regression",
        })
        assert prepared.status_code == 200
        assert prepared.get_json()["summary"]["label_counts"] == {"6.0": 1}

    directly_prepared = prepare_workspace_dataset(records, task_type="regression")
    assert [row["pIC50"] for row in directly_prepared["prepared_records"]] == [6.0]
    assert directly_prepared["summary"]["input_observations"] == 4
    assert directly_prepared["summary"]["excluded_records"] == 3
    assert directly_prepared["summary"]["duplicate_groups_collapsed"] == 0
    dataset = {
        "id": store.run["dataset_ids"][0], "workspace_target_id": target_id,
        "status": "ready_for_training", "records": records, "curated_records": curation["records"],
    }
    monkeypatch.setattr(store, "get_training_datasets_for_run", lambda *_args: [dataset])
    rows, audit = _load_training_inputs(store, store.run)
    _, labels, _, _, _ = _features(rows, pooled=False, task_type="regression")
    assert labels == [6.0]
    for summary in (curation["summary"], directly_prepared["summary"]["activity_curation"], audit):
        assert summary["conflicting_duplicate_groups"] == 1
        assert summary["conflicting_duplicate_rows"] == 2


def test_study_class_only_conflicts_are_excluded_before_features(monkeypatch):
    from services.dataset_curation import curate_dataset
    from services.workspace_preparation import prepare_workspace_dataset
    from services.workspace_training import _features

    store = FakeTrainingStore()
    records = [
        {"smiles": "CCO", "bioactivity_class": "Active"},
        {"smiles": "OCC", "bioactivity_class": "Inactive"},
        {"smiles": "CCN", "bioactivity_class": "Active"},
    ]
    curated, curation = curate_dataset(records)
    dataset = {
        "id": store.run["dataset_ids"][0], "workspace_target_id": "00000000-0000-0000-0000-000000000030",
        "status": "ready_for_training", "records": records, "curated_records": curated,
    }
    monkeypatch.setattr(store, "get_training_datasets_for_run", lambda *_args: [dataset])
    training, audit = _load_training_inputs(store, store.run)
    assert [row["smiles"] for row in curated] == [row["smiles"] for row in training] == ["CCN"]
    assert prepare_workspace_dataset(records, task_type="classification")["summary"]["label_counts"] == {"1": 1}
    assert _features(training, pooled=False, task_type="classification")[1] == [1]
    assert curation["conflicting_duplicate_rows"] == audit["conflicting_duplicate_rows"] == 2


@pytest.mark.parametrize("task_type", ["classification", "regression"])
def test_study_training_rechecks_raw_observations_from_two_saved_datasets(monkeypatch, tmp_path, task_type):
    import app as qsarify_app

    monkeypatch.setattr(qsarify_app, "SUPABASE_URL", "")
    monkeypatch.setenv("QSARIFY_MODEL_ARTIFACT_ROOT", str(tmp_path))
    store = FakeTrainingStore()
    dataset_ids = [*store.run["dataset_ids"], "00000000-0000-0000-0000-000000000021"]
    target_id = "00000000-0000-0000-0000-000000000030"
    datasets = {}
    with qsarify_app.app.test_client() as client:
        for dataset_id, records in zip(dataset_ids, [
            [
                {"smiles": "CCO", "bioactivity_class": "Active"},
                {"smiles": "OCC", "bioactivity_class": "Inactive"},
                {"smiles": "CCN", "pIC50": 6.0},
            ],
            [
                {"smiles": "CCO", "standard_value": 100, "standard_units": "nM", "standard_relation": "="},
                {"smiles": "c1ccccc1", "pIC50": 6.5},
            ],
        ]):
            response = client.post("/api/target-intelligence/dataset-curate", json={
                "workspace_target_id": target_id, "records": records,
            })
            assert response.status_code == 200
            curated_records = response.get_json()["records"]
            prepared = client.post("/api/target-intelligence/dataset-prepare", json={
                "records": curated_records, "task_type": "regression",
            })
            assert prepared.status_code == 200
            datasets[dataset_id] = {
                "id": dataset_id, "workspace_target_id": target_id, "records": records,
                "curated_records": curated_records, "status": prepared.get_json()["status"],
            }
    assert [row["smiles"] for row in datasets[dataset_ids[0]]["curated_records"]] == ["CCN"]
    assert any(row["smiles"] == "CCO" for row in datasets[dataset_ids[1]]["curated_records"])
    store.run.update(task_type=task_type, dataset_ids=dataset_ids)
    monkeypatch.setattr(store, "get_training_datasets_for_run", lambda ids, *_args: [datasets[item] for item in ids])

    training, audit = _load_training_inputs(store, store.run)
    assert sorted((row["smiles"], row["pIC50"]) for row in training) == [("CCN", 6.0), ("c1ccccc1", 6.5)]
    if task_type == "regression":
        result = process_training_run(store.run["id"], store=store)
        assert result["status"] == "ready_for_review"
        group, = result["result_summary"]["groups"]
        assert (group["train_records"], group["test_records"]) == (1, 1)
    else:
        with pytest.raises(ValueError, match="No valid prepared records remain for training"):
            process_training_run(store.run["id"], store=store)
        assert store.run["status"] == "failed"
    for summary in (audit, store.run["result_summary"]["activity_curation"]):
        assert summary["conflicting_duplicate_groups"] == 1
        assert summary["conflicting_duplicate_rows"] == 3


@pytest.mark.parametrize("first_response", [
    {},
    {"pIC50": 6.75},
    {"pIC50": 6.75, "label": 1},
], ids=["one-response", "two-responses", "two-responses-with-legacy-class"])
def test_study_regression_preserves_each_agreeing_finite_response_in_either_order(monkeypatch, first_response):
    import app as qsarify_app
    from services.workspace_preparation import prepare_workspace_dataset
    from services.workspace_training import _features

    monkeypatch.setattr(qsarify_app, "SUPABASE_URL", "")
    store = FakeTrainingStore()
    store.run["task_type"] = "regression"
    target_id = "00000000-0000-0000-0000-000000000030"
    agreeing = [
        {"activity_id": 17, "smiles": "CCO", "bioactivity_class": "Active", **first_response},
        {"activity_id": 18, "smiles": "OCC", "bioactivity_class": "Active", "pIC50": 6.25},
    ]
    expected_sources = {18: 6.25}
    if first_response:
        expected_sources[17] = first_response["pIC50"]
    expected = [*sorted(expected_sources.values()), 6.0]
    inputs = [*agreeing, {"smiles": "CCN", "pIC50": 6.0}]
    with qsarify_app.app.test_client() as client:
        for records in (inputs, inputs[::-1]):
            response = client.post("/api/target-intelligence/dataset-curate", json={
                "workspace_target_id": target_id, "records": records,
            })
            assert response.status_code == 200
            body = response.get_json()
            curated_records = body["records"]
            assert body["summary"]["legacy_label_aliases_normalized"] == int("label" in first_response)
            group = next(row for row in curated_records if row["smiles"] == "CCO")
            assert "label" not in group
            assert {
                source["activity_id"]: source["pIC50"]
                for source in group["activity_class_evidence"] if "pIC50" in source
            } == expected_sources
            prepared = client.post("/api/target-intelligence/dataset-prepare", json={
                "records": curated_records, "task_type": "regression",
            })
            assert prepared.status_code == 200
            summary = prepared.get_json()["summary"]
            assert summary["label_counts"] == {str(value): 1 for value in expected}
            assert summary["excluded_records"] == 0
            assert summary["input_observations"] == 3
            assert summary["duplicate_groups_collapsed"] == 1
            assert summary["duplicate_observations_collapsed"] == 1
            direct = prepare_workspace_dataset(records, task_type="regression")
            assert direct["summary"]["excluded_records"] == 0
            assert [row["pIC50"] for row in direct["prepared_records"]] == expected
            prior_curated = [
                {**row, **({"label": 1} if row["smiles"] == "CCO" and "label" in first_response else {})}
                for row in curated_records
            ]
            for raw_records, fallback in ((records, curated_records), ([], curated_records), ([], prior_curated)):
                dataset = {
                    "id": store.run["dataset_ids"][0], "workspace_target_id": target_id,
                    "records": raw_records, "curated_records": fallback,
                    "status": prepared.get_json()["status"],
                }
                monkeypatch.setattr(store, "get_training_datasets_for_run", lambda *_args: [dataset])
                training, audit = _load_training_inputs(store, store.run)
                assert all("label" not in row for row in training)
                assert _features(training, pooled=False, task_type="regression")[1] == expected
                assert audit["legacy_label_aliases_normalized"] == int(
                    "label" in first_response and (bool(raw_records) or fallback is prior_curated)
                )


@pytest.mark.parametrize("stored_field", ["records", "curated_records"])
def test_study_classification_rejects_conflicting_legacy_alias_in_either_order(monkeypatch, stored_field):
    import app as qsarify_app
    from services import workspace_training_jobs

    monkeypatch.setattr(qsarify_app, "SUPABASE_URL", "")
    monkeypatch.setattr(workspace_training_jobs, "train_workspace_dataset", lambda *_args, **_kwargs: pytest.fail(
        "Contradictory labels reached training"
    ))
    contradictory = {"smiles": "CCO", "bioactivity_class": "Inactive", "label": 1}
    if stored_field == "curated_records":
        contradictory.update(activity_measurements=[], activity_class_evidence=[{"bioactivity_class": "Inactive"}])
    inputs = [
        contradictory,
        {"smiles": "OCC", "bioactivity_class": "Active"},
        {"smiles": "CCN", "bioactivity_class": "Inactive"},
    ]
    error = "conflicting bioactivity_class and legacy label values"
    with qsarify_app.app.test_client() as client:
        for records in (inputs, inputs[::-1]):
            for endpoint in ("dataset-curate", "dataset-prepare"):
                response = client.post(f"/api/target-intelligence/{endpoint}", json={
                    "records": records, "task_type": "classification",
                })
                assert response.status_code == 400
                assert error in response.get_json()["error"]
            store = FakeTrainingStore()
            dataset = {
                "id": store.run["dataset_ids"][0], "workspace_target_id": "00000000-0000-0000-0000-000000000030",
                "status": "ready_for_training", stored_field: records,
            }
            monkeypatch.setattr(store, "get_training_datasets_for_run", lambda *_args: [dataset])
            with pytest.raises(ValueError, match=error):
                process_training_run(store.run["id"], store=store)
            assert store.run["status"] == "failed"
            assert error in store.run["last_error"]
            assert store.artifacts == []


def test_study_regression_uses_curated_only_legacy_response(monkeypatch):
    from services.workspace_training import _features

    store = FakeTrainingStore()
    store.run["task_type"] = "regression"
    dataset = {
        "id": store.run["dataset_ids"][0], "workspace_target_id": "00000000-0000-0000-0000-000000000030",
        "status": "ready_for_training",
        "curated_records": [{
            "smiles": "CCO", "pIC50": 6.25, "bioactivity_class": "Active", "activity_measurements": [],
            "activity_class_evidence": [{"bioactivity_class": "Active", "original_smiles": "OCC"}],
        }],
    }
    monkeypatch.setattr(store, "get_training_datasets_for_run", lambda *_args: [dataset])
    training, _ = _load_training_inputs(store, store.run)
    assert _features(training, pooled=False, task_type="regression")[1] == [6.25]


def test_study_regression_converts_legacy_numeric_response_in_either_order(monkeypatch):
    from services.dataset_curation import curate_dataset
    from services.workspace_training import _features

    store = FakeTrainingStore()
    store.run["task_type"] = "regression"
    inputs = [
        {"smiles": "CCO", "label": "6.25"},
        {"smiles": "CCN", "pIC50": 6.0},
    ]
    for records in (inputs, inputs[::-1]):
        curated, audit = curate_dataset(records)
        assert audit["legacy_label_aliases_normalized"] == 1
        for raw, fallback, aliases in ((records, [], 1), ([], curated, 0), ([], records, 1)):
            dataset = {
                "id": store.run["dataset_ids"][0], "workspace_target_id": "00000000-0000-0000-0000-000000000030",
                "status": "ready_for_training", "records": raw, "curated_records": fallback,
            }
            monkeypatch.setattr(store, "get_training_datasets_for_run", lambda *_args: [dataset])
            training, audit = _load_training_inputs(store, store.run)
            assert _features(training, pooled=False, task_type="regression")[1] == [
                6.25 if row["smiles"] == "CCO" else 6.0 for row in records
            ]
            if aliases:
                assert audit["legacy_label_aliases_normalized"] == aliases
            else:
                assert not audit


@pytest.mark.parametrize("binary", [0, 1])
def test_study_binary_alias_needs_stored_evidence_in_either_order(monkeypatch, binary):
    import app as qsarify_app
    from services.dataset_curation import curate_dataset
    from services.workspace_preparation import prepare_workspace_dataset
    from services.workspace_training import _features

    monkeypatch.setattr(qsarify_app, "SUPABASE_URL", "")
    store = FakeTrainingStore()
    dataset = {
        "id": store.run["dataset_ids"][0], "workspace_target_id": "00000000-0000-0000-0000-000000000030",
        "status": "ready_for_training",
    }
    monkeypatch.setattr(store, "get_training_datasets_for_run", lambda *_args: [dataset])
    inputs = [{"smiles": "CCO", "label": binary}, {"smiles": "CCN", "pIC50": 6.0}]
    error = "ambiguous binary legacy label. Use explicit bioactivity_class or pIC50."
    with qsarify_app.app.test_client() as client:
        for records in (inputs, inputs[::-1]):
            for endpoint in ("dataset-curate", "dataset-prepare"):
                response = client.post(f"/api/target-intelligence/{endpoint}", json={
                    "records": records, "task_type": "regression",
                })
                assert response.status_code == 400
                assert error in response.get_json()["error"]
            for task_type in ("classification", "regression"):
                store.run["task_type"] = task_type
                with pytest.raises(ValueError, match="ambiguous binary legacy label"):
                    prepare_workspace_dataset(records, task_type=task_type)
                for raw, fallback in ((records, []), ([], records)):
                    dataset.update(records=raw, curated_records=fallback)
                    with pytest.raises(ValueError, match="ambiguous binary legacy label"):
                        _load_training_inputs(store, store.run)

            explicit = [{**row, "pIC50": binary} if "label" in row else row for row in records]
            curated, audit = curate_dataset(explicit)
            assert audit["legacy_label_aliases_normalized"] == 1
            prepared = prepare_workspace_dataset(curated, task_type="regression")
            expected = [float(row["pIC50"]) for row in explicit]
            assert [row["pIC50"] for row in prepared["prepared_records"]] == expected
            for raw, fallback in ((explicit, []), ([], curated)):
                dataset.update(records=raw, curated_records=fallback)
                training, _ = _load_training_inputs(store, store.run)
                assert _features(training, pooled=False, task_type="regression")[1] == expected


@pytest.mark.parametrize(("outer", "source", "field"), [
    ({"label": 1}, {"bioactivity_class": "Inactive"}, "bioactivity_class"),
    ({"label": 8.5, "pIC50": 6.25}, {"bioactivity_class": "Active"}, "pIC50"),
    ({"label": 8.5}, {"bioactivity_class": "Active", "pIC50": 6.25}, "pIC50"),
], ids=["nested-class", "outer-response", "nested-response"])
def test_study_rejects_alias_conflicts_with_stored_evidence_before_features(monkeypatch, outer, source, field):
    import app as qsarify_app
    from services import workspace_preparation, workspace_training_jobs

    monkeypatch.setattr(qsarify_app, "SUPABASE_URL", "")
    monkeypatch.setattr(workspace_preparation.AllChem, "GetMorganFingerprintAsBitVect", lambda *_args, **_kwargs: pytest.fail(
        "Contradictory labels reached preparation features"
    ))
    monkeypatch.setattr(workspace_training_jobs, "train_workspace_dataset", lambda *_args, **_kwargs: pytest.fail(
        "Contradictory labels reached training"
    ))
    inputs = [
        {"smiles": "CCO", "activity_measurements": [], "activity_class_evidence": [source], **outer},
        {"smiles": "CCN", "bioactivity_class": "Inactive", "pIC50": 6.0},
    ]
    task_type = "classification" if field == "bioactivity_class" else "regression"
    error = f"conflicting {field} and legacy label values"
    with qsarify_app.app.test_client() as client:
        for records in (inputs, inputs[::-1]):
            for endpoint in ("dataset-curate", "dataset-prepare"):
                response = client.post(f"/api/target-intelligence/{endpoint}", json={
                    "records": records, "task_type": task_type,
                })
                assert response.status_code == 400
                assert error in response.get_json()["error"]
            for stored_field in ("records", "curated_records"):
                store = FakeTrainingStore()
                store.run["task_type"] = task_type
                dataset = {
                    "id": store.run["dataset_ids"][0], "workspace_target_id": "00000000-0000-0000-0000-000000000030",
                    "status": "ready_for_training", stored_field: records,
                }
                monkeypatch.setattr(store, "get_training_datasets_for_run", lambda *_args: [dataset])
                with pytest.raises(ValueError, match=error):
                    process_training_run(store.run["id"], store=store)
                assert store.run["status"] == "failed"
                assert error in store.run["last_error"]
                assert store.artifacts == []


@pytest.fixture
def synthetic_fit(monkeypatch):
    from services import workspace_training_jobs as jobs

    records = [{"target_identity": key, "workspace_target_id": key} for key in ("X", "Y")]
    monkeypatch.setattr(jobs, "_load_training_inputs", lambda *_: (records, {}))
    monkeypatch.setattr(jobs, "train_workspace_dataset", lambda rows, **kw: {
        "architecture": kw["architecture"], "task_type": kw["task_type"],
        "candidates": {"random_forest": {"artifact_path": "synthetic.joblib"}},
    })


@pytest.mark.parametrize("state, expected", [
    ("expired", "expired"), ("legacy", "failed"), ("cancel", "cancelled"),
    ("missing", "failed"), ("foreign", "failed"), ("ahead", "failed"),
])
def test_unverified_scopes_leave_queue_without_blocking_next_job(synthetic_fit, state, expected):
    store = BothTrainingStore()
    for child in store.children:
        child.update(status="completed", result_summary={"previous": True})
    store.run.update(attempt_count=2, artifact_ids=["old"], result_summary={"previous": True})
    if state == "expired":
        store.run["expires_at"] = "2000-01-01T00:00:00+00:00"
    elif state == "cancel":
        store.run["cancel_requested"] = True
    elif state == "missing":
        store.children.pop()
    elif state in {"foreign", "ahead"}:
        for child in store.children:
            child.update(status="queued", attempt_count=2)
        store.children[0].update({"user_id": "other"} if state == "foreign" else {"attempt_count": 3})
    original = deepcopy(store.children)
    later = FakeTrainingStore().run
    later["id"] = "later"
    store.later = [later]
    first, = process_pending_training_runs(limit=1, store=store)
    assert first["status"] == store.run["status"] == expected
    assert first["attempt_count"] == 2 and first["completed_at"] and first["last_error"]
    assert first["artifact_ids"] == [] and first["result_summary"] == {}
    assert not store.artifacts and later["status"] == "queued" and store.children == original
    second, = process_pending_training_runs(limit=1, store=store)
    assert second["id"] == "later" and second["status"] == "ready_for_review"
    assert store.artifacts and all(published_artifact_root(store, row)["id"] == "later" for row in store.artifacts)
    assert process_pending_training_runs(limit=1, store=store) == []


@pytest.mark.parametrize("race", ["claim", "retry", "publish", "owner"])
def test_stale_queue_reader_cannot_retire_another_workers_run(monkeypatch, race):
    store = BothTrainingStore()
    request = store.request
    snapshot = []

    def concurrent(method, path, *, params=None, payload=None):
        if method == "GET" and "parent_run_id" in params:
            for child in store.children:
                child["status"] = "training"
            if race == "claim":
                store.run["status"] = "training"
            elif race == "retry":
                store.run["attempt_count"] += 1
            elif race == "publish":
                store.run.update(status="ready_for_review", artifact_ids=["winner"])
            else:
                store.run["user_id"] = "other"
            snapshot.extend(deepcopy([store.run, *store.children]))
        assert method == "GET"
        return request(method, path, params=params, payload=payload)

    monkeypatch.setattr(store, "request", concurrent)
    process_training_run(store.run["id"], store, expected_attempt=1)
    assert snapshot == [store.run, *store.children]


@pytest.mark.parametrize("fault", [
    "normal", "before", "after", "empty_ack", "claim_ack", "child_ack", "cancel", "cancel_publish",
    "expiry", "empty", "partial", "duplicate", "foreign", "wrong_scope", "lost_insert", "child_changed",
    "cancel_after_insert", "cancel_during_child_write", "cancel_after_children",
])
def test_publication_faults(monkeypatch, synthetic_fit, fault):
    store = BothTrainingStore()
    request = store.request

    def inject(method, path, *, params=None, payload=None):
        stage = payload.get("status") if method == "PATCH" else None
        if stage == "ready_for_review":
            if fault == "before":
                raise RuntimeError("before commit")
            if fault == "cancel_publish":
                store.run.update(status="cancelling", cancel_requested=True)
            if fault == "expiry":
                store.run.update(expires_at="2000-01-01T00:00:00+00:00")
            if fault == "cancel_after_children":
                store.run.update(status="cancelled", cancel_requested=True)
        if stage == "completed" and fault == "cancel_during_child_write":
            store.run.update(status="cancelled", cancel_requested=True)
        rows = request(method, path, params=params, payload=payload)
        if stage == "completed" and fault == "child_changed" and store.children[1]["status"] == "completed":
            store.children[0].update(status="cancelled", cancel_requested=True)
        if stage == "evaluating" and fault == "cancel":
            store.run["cancel_requested"] = True
        if stage == "ready_for_review" and fault == "empty_ack":
            return []
        if (stage, fault) in {("validating", "claim_ack"), ("completed", "child_ack"), ("ready_for_review", "after")}:
            raise RuntimeError("after commit")
        if method == "POST":
            assert all(published_artifact_root(store, row) is None for row in rows)
            if fault == "cancel_after_insert":
                store.run.update(status="cancelled", cancel_requested=True)
            if fault == "lost_insert":
                raise RuntimeError("lost response")
            if fault == "empty":
                return []
            if fault == "partial":
                return rows[1:]
            if fault == "duplicate":
                rows[0] = rows[1]
            if fault == "foreign":
                rows[0]["id"] = "foreign"
            if fault == "wrong_scope":
                rows[0]["training_run_id"] = store.run["id"]
        return rows

    monkeypatch.setattr(store, "request", inject)
    if fault in {"before", "empty", "partial", "duplicate", "foreign", "wrong_scope", "lost_insert", "child_changed"}:
        with pytest.raises((RuntimeError, ValueError)):
            process_training_run(store.run["id"], store)
        expected = "failed"
    else:
        expected = "cancelled" if fault.startswith("cancel") else "expired" if fault == "expiry" else "ready_for_review"
        assert process_training_run(store.run["id"], store)["status"] == expected
    assert store.run["status"] == expected
    success = expected == "ready_for_review"
    if fault == "child_changed":
        assert [child["status"] for child in store.children] == ["cancelled", "failed"]
    else:
        assert {child["status"] for child in store.children} == ({"completed"} if success else {expected})
    assert len(store.artifacts) == (0 if fault == "cancel" else 3)
    assert store.run["artifact_ids"] == ([a["id"] for a in store.artifacts] if success else [])
    for row in store.artifacts:
        assert bool(published_artifact_root(store, row)) == success


@pytest.mark.parametrize("response", ["empty", "timeout"])
def test_losing_worker_never_adopts_another_claim(monkeypatch, synthetic_fit, response):
    store = BothTrainingStore()
    request = store.request

    def claim(method, path, *, params=None, payload=None):
        if method == "PATCH" and payload["status"] == "validating":
            store.run.update(status="validating", result_summary={"claim_id": "different-worker"})
            if response == "timeout":
                raise RuntimeError("claim timed out")
            return []
        return request(method, path, params=params, payload=payload)

    monkeypatch.setattr(store, "request", claim)
    process_training_run(store.run["id"], store)
    assert store.run["result_summary"] == {"claim_id": "different-worker"}
    assert store.run["status"] == "validating"
    assert not store.artifacts and all(child["status"] == "queued" for child in store.children)


@pytest.mark.parametrize("race", ["training", "completed", "ready_for_review", "exception"])
def test_late_worker_cannot_change_requeued_attempt(monkeypatch, synthetic_fit, race):
    store = BothTrainingStore()
    request = store.request
    snapshots = []

    def inject(method, path, *, params=None, payload=None):
        if not snapshots and method == "PATCH" and payload["status"] == ("ready_for_review" if race == "exception" else race):
            for row in [store.run, *store.children]:
                row.update(attempt_count=2, status="queued", cancel_requested=False, result_summary={}, artifact_ids=[])
                snapshots.append(deepcopy(row))
            if race == "exception":
                raise RuntimeError("late worker")
        return request(method, path, params=params, payload=payload)

    monkeypatch.setattr(store, "request", inject)
    process_training_run(store.run["id"], store, expected_attempt=1)
    assert snapshots == [store.run, *store.children]
    old = list(store.artifacts)
    process_training_run(store.run["id"], store, expected_attempt=1)
    assert snapshots == [store.run, *store.children]
    current = process_training_run(store.run["id"], store, expected_attempt=2)
    assert current["status"] == "ready_for_review"
    assert len(current["artifact_ids"]) == 3
    assert all(published_artifact_root(store, row) is None for row in old)
    assert all(published_artifact_root(store, row) == current for row in store.artifacts[len(old):])


@pytest.mark.parametrize("architecture", ["separate_models", "pooled_multitarget", "both"])
def test_history_needs_successful_matching_root(synthetic_fit, architecture):
    store = BothTrainingStore() if architecture == "both" else FakeTrainingStore()
    store.run["architecture"] = architecture
    process_training_run(store.run["id"], store)
    for row in store.artifacts:
        row["model_card"].pop("attempt_count")  # Baseline historical card.
        assert published_artifact_root(store, row) == store.run
        if row["workspace_target_id"] == "X":
            assert published_artifact_root(store, {**row, "workspace_target_id": "Y"}) is None
        for changes in [
            {"id": "orphan"}, {"user_id": "foreign"}, {"workspace_id": "foreign"}, {"status": "failed"},
            {"training_run_id": "missing"}, {"model_card": {"attempt_count": 0}}, {"model_family": "other"},
            {"model_card": {"training_run_id": "other"}}, {"workspace_target_id": "other"},
        ]:
            assert published_artifact_root(store, {**row, **changes}) is None
        if architecture == "both":
            child = next(c for c in store.children if c["id"] == row["training_run_id"])
            for key, value in (("status", "training"), ("attempt_count", 0), ("parent_run_id", "other"),
                               ("cancel_requested", True), ("execution_scope", "single")):
                original = child[key]
                child[key] = value
                assert published_artifact_root(store, row) is None
                child[key] = original
        store.run["cancel_requested"] = True
        assert published_artifact_root(store, row) is None
        store.run["cancel_requested"] = False
        store.run["status"] = "failed"
        assert published_artifact_root(store, row) is None
        store.run["status"] = "completed"
    for group in store.run["result_summary"]["groups"]:
        group["candidates"]["random_forest"].pop("artifact_id")
    store.run["result_summary"].pop("attempt_count")
    assert all(published_artifact_root(store, row) == store.run for row in store.artifacts)
    store.run["result_summary"]["attempt_count"] = 2
    assert all(published_artifact_root(store, row) is None for row in store.artifacts)
    store.run["result_summary"] = {}
    store.run["model_names"] = ["other_family"]
    assert all(published_artifact_root(store, row) is None for row in store.artifacts)
