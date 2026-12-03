import json

import pytest

import services.workspace_preparation as preparation


def test_classification_preparation_is_scaffold_aware_and_counts_labels():
    inputs = [
        {"smiles": "CCO", "bioactivity_class": "Active", "molecule_chembl_id": "CHEMBL1"},
        {"smiles": "CCN", "bioactivity_class": "Inactive", "molecule_chembl_id": "CHEMBL2"},
    ]
    for records in (inputs, inputs[::-1]):
        result = preparation.prepare_workspace_dataset(records, task_type="classification")
        assert result["summary"]["task_type"] == "classification"
        assert result["summary"]["split_strategy"] == "scaffold_disjoint"
        assert result["summary"]["label_counts"] == {"1": 1, "0": 1}
        assert result["summary"]["feature_width"] == 2053
        assert [row["bioactivity_class"] for row in result["prepared_records"]] == [
            row["bioactivity_class"] for row in records
        ]
        assert all("label" not in row for row in result["prepared_records"])


def test_pooled_preparation_records_target_identity():
    result = preparation.prepare_workspace_dataset([
        {"smiles": "CCO", "pIC50": 6.2, "target_identity": "P12345"},
        {"smiles": "CCN", "pIC50": 5.1, "target_identity": "P54321"},
    ], task_type="regression", pooled=True)
    assert result["summary"]["pooled"] is True
    assert result["summary"]["target_counts"] == {"P12345": 1, "P54321": 1}
    assert all(row["target_identity"] for row in result["prepared_records"])


@pytest.mark.parametrize("serialized", [False, True])
def test_preparation_counts_all_rejected_class_observations_in_either_order(serialized):
    evidence = [{"bioactivity_class": "Active"}, {"bioactivity_class": "Unknown"}]
    for sources in (evidence, evidence[::-1]):
        inputs = [
            {"smiles": "CCO", "activity_measurements": [],
             "activity_class_evidence": json.dumps(sources) if serialized else sources},
            {"smiles": "CCN", "bioactivity_class": "Inactive"},
        ]
        for records in (inputs, inputs[::-1]):
            summary = preparation.prepare_workspace_dataset(records, task_type="classification")["summary"]
            assert summary["input_observations"] == 3
            assert summary["excluded_records"] == 2
            assert summary["prepared_records"] == 1
            assert summary["label_counts"] == {"0": 1}
