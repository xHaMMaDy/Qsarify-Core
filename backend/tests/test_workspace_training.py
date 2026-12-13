import hashlib
import json
from pathlib import Path
import tempfile

import pytest
from rdkit import Chem
from rdkit.Chem.Scaffolds import MurckoScaffold
from sklearn.model_selection import GroupShuffleSplit

from services import workspace_training
from services.curation import curate_smiles
from services.workspace_preparation import prepare_workspace_dataset
from services.workspace_training import train_workspace_dataset


def _records():
    smiles = ["CCO", "CCN", "C1CCCCC1", "CC1CCCCC1", "c1ccccc1", "Cc1ccccc1",
              "C1CCCC1", "CC1CCCC1", "C1CC1", "CC1CC1"]
    return [{"smiles": value, "bioactivity_class": "Active" if index % 2 else "Inactive", "target_identity": "P12345"} for index, value in enumerate(smiles)]


def test_classification_training_returns_candidates_metrics_and_ad():
    with tempfile.TemporaryDirectory() as folder:
        result = train_workspace_dataset(_records(), task_type="classification", architecture="separate_models", model_names=["random_forest", "extra_trees"], workspace_id="00000000-0000-0000-0000-000000000001", artifact_root=folder)
    assert result["best_model"] in {"random_forest", "extra_trees"}
    assert result["candidates"][result["best_model"]]["metrics"]["mcc"] <= 1.0
    assert "out_of_domain_fraction" in result["candidates"][result["best_model"]]["ad"]


def test_pooled_regression_keeps_target_vocabulary():
    records = [{**row, "pIC50": 5.0 + (index / 10), "target_identity": "P12345" if index % 2 else "P54321"} for index, row in enumerate(_records())]
    with tempfile.TemporaryDirectory() as folder:
        result = train_workspace_dataset(records, task_type="regression", architecture="pooled_multitarget", model_names=["linear_regression"], workspace_id="00000000-0000-0000-0000-000000000002", artifact_root=folder)
    assert result["target_vocabulary"] == ["P12345", "P54321"]
    assert "r2" in result["candidates"]["linear_regression"]["metrics"]


def test_training_computes_scaffolds_when_collected_rows_do_not_include_them():
    records = _records()
    with tempfile.TemporaryDirectory() as folder:
        result = train_workspace_dataset(records, task_type="classification", architecture="separate_models", model_names=["random_forest"], workspace_id="00000000-0000-0000-0000-000000000003", artifact_root=folder)
    assert result["scaffold_count"] == 5


def _train(records, tmp_path, task_type="classification", pooled=False):
    family = "linear_regression" if task_type == "regression" else "logistic_regression"
    result = train_workspace_dataset(
        records, task_type=task_type, architecture="pooled_multitarget" if pooled else "separate_models",
        model_names=[family], workspace_id="00000000-0000-0000-0000-000000000003", artifact_root=str(tmp_path),
    )
    candidate = result["candidates"][family]
    contents = Path(candidate["manifest_path"]).read_bytes()
    assert hashlib.sha256(contents).hexdigest() == candidate["manifest"]["manifest_sha256"]
    assert "split_assignments" not in candidate["manifest"]
    return json.loads(contents)


@pytest.mark.parametrize("case", ["separate", "pooled", "regression"])
def test_verified_scaffold_assignments_match_real_split_in_either_order(tmp_path, case):
    pooled = case == "pooled"
    task = "regression" if case == "regression" else "classification"
    if task == "regression":
        rows = [
            {"smiles": smiles, "pIC50": response, "target_identity": "A"}
            for smiles, response in [("CCN", 6), ("CC[NH3+].[Cl-]", 5), ("c1ccccc1", 7)]
        ]
    else:
        smiles = ["CCO", "CCN", "c1ccccc1", "Cc1ccccc1"]
        if pooled:
            smiles += ["OCC", "CC[NH3+].[Cl-]"]
        rows = [
            {"smiles": value, "target_identity": "A" if i < 4 else "B",
             "bioactivity_class": "Active" if i in (0, 3, 4) else "Inactive"}
            for i, value in enumerate(smiles)
        ]

    supplied = {"separate": "xyxy", "pooled": "xxxxyy", "regression": "xyx"}[case]
    conflicting = [{**row, "scaffold": key} for row, key in zip(rows, supplied, strict=True)]
    with pytest.raises(ValueError, match="Scaffold mismatch"):
        _train(conflicting, tmp_path, task, pooled)
    for records in (rows, rows[::-1]):
        parents = [curate_smiles(row["smiles"]) for row in records]
        groups = [
            Chem.MolToSmiles(MurckoScaffold.GetScaffoldForMol(Chem.MolFromSmiles(parent))) or "__acyclic__"
            for parent in parents
        ]
        assert set(groups) == {"__acyclic__", "c1ccccc1"}
        train, test = next(GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=13).split(records, groups=groups))
        for inputs in (records, [{**row, "scaffold": group} for row, group in zip(records, groups, strict=True)]):
            prepared = prepare_workspace_dataset(inputs, task_type=task, pooled=pooled)
            assert [row["scaffold"] for row in prepared["prepared_records"]] == groups
            manifest = _train(inputs, tmp_path, task, pooled)
            assert manifest["scaffold_split"]["schema_version"] == "workspace-scaffold-split-v1"
            assert manifest["scaffold_split"]["seed"] == manifest["fitted_reference"]["split_seed"] == 13
            assert manifest["scaffold_count"] == prepared["summary"]["scaffold_count"] == 2
            assignments = manifest["split_assignments"]
            assert [row["record_index"] for row in assignments] == list(range(len(inputs)))
            keys = sorted(set(groups))
            assert [keys[row["scaffold_group"]] for row in assignments] == groups
            fitted = {row["record_index"] for row in assignments if row["partition"] == "fitted"}
            held_out = {row["record_index"] for row in assignments if row["partition"] == "test"}
            assert fitted == set(train) and held_out == set(test)
            for identities in (parents, groups):
                assert {identities[i] for i in fitted}.isdisjoint(identities[i] for i in held_out)
            references = manifest["fitted_reference_rows"]
            assert {row["record_index"] for row in references} == fitted
            for row in references:
                i = row["record_index"]
                assert (row["curated_smiles"], row["scaffold"]) == (parents[i], groups[i])


@pytest.mark.parametrize("task,pooled", [("classification", False), ("classification", True), ("regression", False)])
def test_conflicting_scaffold_is_rejected_before_fit(monkeypatch, tmp_path, task, pooled):
    rows = [{**row, "pIC50": 5 + i / 10} for i, row in enumerate(_records())]
    rows.append({"smiles": "CC[NH3+].[Cl-]", "bioactivity_class": "Active", "pIC50": 6,
                 "target_identity": "B" if pooled else "P12345", "scaffold": "y"})
    monkeypatch.setattr(workspace_training, "_fit_candidate", lambda *_: pytest.fail("Unexpected fit"))
    error = "Scaffold mismatch for curated parent 'CCN'.*expected '__acyclic__'.*got 'y'"
    with pytest.raises(ValueError, match=error):
        prepare_workspace_dataset(rows, task_type=task, pooled=pooled)
    with pytest.raises(ValueError, match=error):
        _train(rows, tmp_path, task, pooled)
    assert not list(tmp_path.iterdir())


@pytest.mark.parametrize("failure", ["exception", "missing", "empty_ring"])
def test_scaffold_derivation_failure_is_not_an_acyclic_group(monkeypatch, tmp_path, failure):
    def broken_scaffold(**kwargs):
        if failure == "exception":
            raise RuntimeError("forced derivation failure")
        return None if failure == "missing" else ""

    monkeypatch.setattr(MurckoScaffold, "MurckoScaffoldSmiles", broken_scaffold)
    rows = _records()[2:]
    with pytest.raises(ValueError, match="Could not derive.*scaffold.*C1CCCCC1"):
        prepare_workspace_dataset(rows, task_type="classification")
    with pytest.raises(ValueError, match="Could not derive.*scaffold.*C1CCCCC1"):
        _train(rows, tmp_path)
    assert not list(tmp_path.iterdir())


def test_infeasible_splits_explain_group_and_class_requirements(tmp_path):
    rows = [{**row, "smiles": smiles, "scaffold": key} for row, smiles, key in zip(
        _records()[:4], ["CCO", "CCN", "CCC", "CCCl"], [None, "", "__acyclic__", None], strict=True,
    )]
    assert prepare_workspace_dataset(rows, task_type="classification")["summary"]["scaffold_count"] == 1
    with pytest.raises(ValueError, match="At least two scaffold groups.*acyclic"):
        _train(rows, tmp_path)
    with pytest.raises(ValueError, match="Scaffold mismatch"):
        _train([{**row, "scaffold": key} for row, key in zip(rows, "xxyy", strict=True)], tmp_path)
    with pytest.raises(ValueError, match="At least two scaffold groups"):
        _train(_records()[2:4], tmp_path)
    with pytest.raises(ValueError, match="both classes in both partitions"):
        _train([_records()[0], _records()[3]], tmp_path)
    assert not list(tmp_path.iterdir())


def test_split_ledger_tracks_selected_seed_and_input_positions_after_exclusions(tmp_path):
    # Seed 13 holds out the single acyclic observation. Seed 42 holds out cyclohexane.
    rows = [
        {"smiles": "not-a-smiles", "bioactivity_class": "Active"},
        {"canonical_smiles": "CCO", "bioactivity_class": "Inactive"},
        {"smiles": "C1CCCCC1", "bioactivity_class": "Active"},
        {"smiles": "CC1CCCCC1", "bioactivity_class": "Inactive"},
        {"smiles": "C1CCC1"},
        {"smiles": "c1ccccc1", "bioactivity_class": "Active"},
        {"original_smiles": "Cc1ccccc1", "bioactivity_class": "Inactive"},
    ]
    manifest = _train([{**row, "target_identity": "A"} for row in rows], tmp_path)
    assert manifest["scaffold_split"]["seed"] == manifest["fitted_reference"]["split_seed"] == 42
    assert [(row["record_index"], row["partition"]) for row in manifest["split_assignments"]] == [
        (1, "fitted"), (2, "test"), (3, "test"), (5, "fitted"), (6, "fitted"),
    ]
    assert [row["record_index"] for row in manifest["fitted_reference_rows"]] == [1, 5, 6]
