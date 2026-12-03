import json
from pathlib import Path
import subprocess
from io import StringIO

import pandas as pd
import pytest

from experiments.run_benchmark import prepare_benchmark_frame
from services.activity_curation import classify_activity, curate_activity_records
from services.dataset_curation import curate_dataset
from services.workspace_preparation import prepare_workspace_dataset


@pytest.mark.parametrize(
    ("relation", "value", "label", "point", "reason"),
    [
        ("=", 10000, "Active", 10000, None),
        ("=", 10001, "Inactive", 10001, None),
        ("~", 7000, "Active", 7000, None),
        ("~", 20000, "Inactive", 20000, None),
        (">", 10000, "Inactive", None, None),
        (">=", 10000, "Inactive", None, None),
        (">", 20000, "Inactive", None, None),
        (">", 9999, None, None, "inconclusive_bound"),
        (">=", 9999, None, None, "inconclusive_bound"),
        ("<", 10000, "Active", None, None),
        ("<=", 10000, "Active", None, None),
        ("<", 10001, None, None, "inconclusive_bound"),
        ("<=", 10001, None, None, "inconclusive_bound"),
        ("=", None, None, None, "missing_activity"),
        ("=", 0, None, None, "non_positive_activity"),
        ("=", -1, None, None, "non_positive_activity"),
        ("=", float("inf"), None, None, "invalid_activity"),
        ("=", "not measured", None, None, "invalid_activity"),
        ("?", 100, None, None, "unsupported_relation"),
        (None, 100, None, None, "unsupported_relation"),
    ],
)
def test_directional_cutoff_policy(relation, value, label, point, reason):
    assert classify_activity({"standard_relation": relation, "standard_value": value}, 10000) == (
        label, point, relation, reason,
    )


def test_relation_fallback_and_legacy_qualifier_missing():
    assert classify_activity({"relation": ">", "standard_value": 10000}, 10000)[0] == "Inactive"
    assert classify_activity({"standard_value": 50, "activity_id": 12}, 10000)[-1] == "unsupported_relation"
    assert classify_activity({"standard_value": 50}, 10000)[0] == "Active"


def measurement(target, smiles, relation, value):
    return {
        "target_name": target, "smiles": smiles, "standard_relation": relation,
        "standard_value": value, "standard_units": "nM", "bioactivity_class": "Active",
    }


def test_workspace_and_benchmark_agree_and_preserve_qualifier_evidence():
    rows = [
        measurement("A", "CCO", "=", 200),
        measurement("A", "C(C)O", "~", 800),
        measurement("A", "CCO", "<", 10000),
        measurement("A", "CCO", ">", 100),
        measurement("B", "CCO", ">", 10000),
        measurement("A", "CCN", "=", 200),
        measurement("A", "CCN", ">", 10000),
        measurement("A", "COC", "<=", 20000),
        measurement("A", "CCCl", "=", None),
        measurement("A", "CCBr", "=", 0),
    ]
    workspace, audit = curate_dataset(rows)
    benchmark, benchmark_audit = prepare_benchmark_frame(pd.DataFrame(rows), one_hot_column="target_name")

    assert benchmark[["target_name", "smiles", "bioactivity_class"]].to_dict("records") == [
        {key: row[key] for key in ("target_name", "smiles", "bioactivity_class")} for row in workspace
    ]
    assert [row["bioactivity_class"] for row in workspace] == ["Active", "Inactive"]
    assert [row["standard_value"] for row in workspace] == [500, None]
    assert workspace[1]["standard_relation"] == ">"
    assert workspace[1]["pIC50"] is None
    assert [row["standard_relation"] for row in workspace[0]["activity_measurements"]] == ["=", "~", "<", ">"]
    assert audit["conflicting_duplicate_groups"] == 1
    assert audit["ambiguous_groups_dropped"] == 1
    assert audit["exclusion_counts"]["missing_activity"] == 1
    assert audit["exclusion_counts"]["non_positive_activity"] == 1
    assert audit["exclusion_counts"] == benchmark_audit["exclusion_counts"]

    assert curate_dataset(workspace)[0] == workspace
    assert prepare_workspace_dataset(workspace, task_type="classification")["summary"]["prepared_records"] == 2
    assert prepare_workspace_dataset(workspace, task_type="regression")["summary"]["prepared_records"] == 1


def test_workspace_curation_uses_collection_threshold_from_row():
    row = measurement("A", "CCO", ">", 500)
    row["activity_threshold_nm"] = 500
    rows, audit = curate_dataset([row])
    assert rows[0]["bioactivity_class"] == "Inactive"
    assert audit["activity_threshold_nm"] == 500



def test_group_provenance_survives_csv_round_trip():
    rows, _ = curate_dataset([
        measurement("A", "CCO", "=", 200),
        measurement("A", "CCO", "<", 800),
        measurement("A", "CCN", ">", 10000),
    ])
    exported = pd.DataFrame(rows)
    exported["activity_measurements"] = exported["activity_measurements"].map(json.dumps)
    restored = pd.read_csv(StringIO(exported.to_csv(index=False)))
    model_rows, _ = prepare_benchmark_frame(restored, one_hot_column="target_name")
    assert model_rows["bioactivity_class"].tolist() == ["Active", "Inactive"]
    assert model_rows["activity_measurements"].tolist() == [row["activity_measurements"] for row in rows]


def test_identifier_only_labels_survive_mixed_rows_but_invalid_measurements_do_not():
    rows = [
        {"smiles": "CCO", "activity_id": 1, "bioactivity_class": "Inactive"},
        {"smiles": "CCN", "standard_value": None, "bioactivity_class": "Active"},
        {"smiles": "CCC", "standard_value": "invalid", "bioactivity_class": "Inactive"},
        {"smiles": "COC", "activity_measurements": None, "bioactivity_class": "Active"},
        measurement("A", "CCCl", "=", 25),
    ]
    workspace, audit = curate_dataset(rows)
    benchmark, benchmark_audit = prepare_benchmark_frame(rows, one_hot_column=None)

    expected = {"CCO": "Inactive", "CCCl": "Active"}
    assert {row["smiles"]: row["bioactivity_class"] for row in workspace} == expected
    assert benchmark.set_index("smiles")["bioactivity_class"].to_dict() == expected
    prepared = prepare_workspace_dataset(rows, task_type="classification")
    assert prepared["summary"]["label_counts"] == {"0": 1, "1": 1}
    for summary in (audit, benchmark_audit, prepared["summary"]["activity_curation"]):
        assert summary["exclusion_counts"]["missing_activity"] == 1
        assert summary["exclusion_counts"]["invalid_activity"] == 1
        assert summary["exclusion_counts"]["invalid_activity_provenance"] == 1


def test_endpoint_identity_survives_curation_and_prevents_mixed_point_estimate():
    ki = {**measurement("A", "CCO", "=", 25), "standard_type": "Ki"}
    ic50 = {**measurement("A", "CCO", "=", 100), "standard_type": "IC50"}
    rows, _ = curate_activity_records([ki])
    assert rows[0]["activity_measurements"][0]["standard_type"] == "Ki"
    assert curate_activity_records(rows)[0] == rows

    with pytest.raises(ValueError, match="incompatible activity endpoints"):
        curate_activity_records([ki, ic50])
    with pytest.raises(ValueError, match="incompatible activity endpoints"):
        curate_activity_records([rows[0], ic50])



def test_mixed_activity_agreement_precedes_workspace_and_benchmark_features():
    rows = [
        {**measurement("T1", "CCO", "=", 25), "bioactivity_class": "Inactive"},
        {"target_name": "T1", "smiles": "C(C)O", "bioactivity_class": "Inactive"},
        measurement("T1", "CCC", "=", 50),
        {"target_name": "T1", "smiles": "CCC", "bioactivity_class": "Active"},
        {"target_name": "T2", "smiles": "CCO", "bioactivity_class": "Inactive"},
        {"target_name": "T1", "smiles": "CCN", "bioactivity_class": "Inactive"},
    ]
    workspace, audit = curate_dataset(rows)
    benchmark, benchmark_audit = prepare_benchmark_frame(rows, one_hot_column=None)
    prepared = prepare_workspace_dataset(rows, task_type="classification")["summary"]
    expected = {("T1", "CCC"): "Active", ("T1", "CCN"): "Inactive", ("T2", "CCO"): "Inactive"}

    for retained in (workspace, benchmark.to_dict("records")):
        assert len(retained) == len(expected)
        assert {(row["target_name"], row["smiles"]): row["bioactivity_class"] for row in retained} == expected
        assert next(row for row in retained if row["smiles"] == "CCC")["standard_value"] == 50
    for summary in (audit, benchmark_audit, prepared["activity_curation"]):
        assert summary["conflicting_duplicate_groups"] == 1
        assert summary["conflicting_duplicate_rows"] == 2
        assert summary["duplicate_rows_collapsed"] == 1
    assert prepared["label_counts"] == {"0": 2, "1": 1}


@pytest.mark.parametrize("relation", ["=", ">"])
def test_mixed_export_preserves_original_evidence_when_rechecking_cutoff(relation):
    measured = {**measurement("T1", "CCO", relation, 750), "activity_id": 17}
    explicit = {"target_name": "T1", "smiles": "OCC", "bioactivity_class": "Active", "activity_id": 18}
    exported, _ = curate_dataset([measured, explicit], threshold_nm=10000)
    assert len(exported) == 1
    item = exported[0]
    assert item["bioactivity_class"] == "Active"
    assert item["activity_measurements"][0]["activity_id"] == 17
    assert item["activity_measurements"][0]["standard_relation"] == relation
    assert item["activity_class_evidence"] == [{
        "target_name": "T1", "original_smiles": "OCC", "bioactivity_class": "Active", "activity_id": 18,
    }]
    assert curate_dataset(exported)[0] == exported

    frame = pd.DataFrame(exported)
    for column in ("activity_measurements", "activity_class_evidence"):
        frame[column] = frame[column].map(json.dumps)
    restored = pd.read_csv(StringIO(frame.to_csv(index=False)))
    restored = restored.astype(object).where(restored.notna(), None).to_dict("records")
    for retained, audit in (
        curate_activity_records([measured], class_only_records=[explicit], threshold_nm=500),
        curate_activity_records(exported, threshold_nm=500),
        curate_activity_records(restored, threshold_nm=500),
    ):
        assert retained == []
        assert audit["conflicting_duplicate_groups"] == 1
        assert audit["conflicting_duplicate_rows"] == 2

    retained, audit = prepare_benchmark_frame(
        restored + [measurement("T1", "CCN", "=", 25)], one_hot_column="target_name", activity_threshold_nm=500,
    )
    assert retained[["smiles", "bioactivity_class"]].values.tolist() == [["CCN", "Active"]]
    assert audit["conflicting_duplicate_groups"] == 1
    assert audit["conflicting_duplicate_rows"] == 2


def test_target_grouping_normalizes_numeric_ids_without_collapsing_leading_zeros():
    measured = {"protein_id": 123, "smiles": "CCO", "standard_value": 25, "standard_relation": "="}
    labels = [
        {"protein_id": "123", "smiles": "OCC", "bioactivity_class": "Inactive"},
        {"protein_id": "00123", "smiles": "CCO", "bioactivity_class": "Active"},
    ]
    rows, audit = curate_activity_records([measured], class_only_records=labels)
    assert [row["protein_id"] for row in rows] == ["00123"]
    assert audit["conflicting_duplicate_groups"] == 1
    assert audit["conflicting_duplicate_rows"] == 2


def test_class_only_json_export_preserves_each_explicit_activity_id(tmp_path):
    from experiments.run_benchmark import load_benchmark_input

    explicit = [
        {"target_name": "T1", "smiles": smiles, "bioactivity_class": "Active", "activity_id": identifier}
        for smiles, identifier in (("CCO", 17), ("OCC", 18))
    ]
    control = measurement("T1", "CCN", "=", 25)
    curated, _ = curate_dataset(explicit + [control], threshold_nm=500)
    explicit_group = next(row for row in curated if row["smiles"] == "CCO")
    assert explicit_group["activity_measurements"] == []
    assert [source["activity_id"] for source in explicit_group["activity_class_evidence"]] == [17, 18]
    export = tmp_path / "curated.json"
    export.write_text(json.dumps({"records": curated, "collection_config": {"threshold_nm": 500}}), encoding="utf-8")
    opposition = measurement("T1", "OCC", "=", 750)
    opposition["activity_threshold_nm"] = 500
    for records in (explicit + [control], load_benchmark_input(export)):
        retained, audit = prepare_benchmark_frame(records + [opposition], one_hot_column="target_name")
        assert retained[["smiles", "bioactivity_class"]].values.tolist() == [["CCN", "Active"]]
        assert audit["conflicting_duplicate_groups"] == 1
        assert audit["conflicting_duplicate_rows"] == 3


@pytest.mark.parametrize("relation", [">", ">="])
def test_browser_csv_preserves_activity_evidence_and_saved_cutoff(relation):
    measured = measurement("T1", "CCO", "=", 750)
    explicit = [
        {"target_name": "T1", "smiles": "OCC", "bioactivity_class": "Active", "activity_id": 17},
        {"target_name": "T1", "smiles": "CCN", "bioactivity_class": "Active", "activity_id": 18},
    ]
    cutoff_records = [
        {**measurement("T1", "CCF", relation, 500), "activity_threshold_nm": 500, "standard_type": "Ki"},
        {**measurement("T2", "CCF", "=", 750), "activity_threshold_nm": 500, "standard_type": "IC50"},
        {**measurement("T1", "CCC", "=", 100), "activity_threshold_nm": 500},
        {**measurement("T1", "CCC", ">", 500), "activity_threshold_nm": 500},
    ]
    invalid = [
        {**measurement("T1", smiles, "=", value), "bioactivity_class": "Inactive"}
        for smiles, value in (("CCCl", None), ("CCBr", "inf"), ("COC", 0))
    ]
    exported, audit = curate_dataset([measured, *cutoff_records, *invalid, *explicit], threshold_nm=10000)
    assert audit["invalid_activity_rows"] == 3
    assert audit["conflicting_duplicate_groups"] == 1
    browser = Path(__file__).resolve().parents[2] / "frontend" / "app" / "DataCollection"
    script = """
        import { readFileSync } from 'node:fs'
        import { collectionCsv } from './collectionCsv.ts'
        import { prepareCollection } from './collectionResult.ts'
        const { rows, audit } = JSON.parse(readFileSync(0, 'utf8'))
        process.stdout.write(collectionCsv(prepareCollection(rows, audit, 'IC50').records))
    """
    csv = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        cwd=browser, input=json.dumps({"rows": exported, "audit": audit}),
        text=True, encoding="utf-8", capture_output=True, check=True,
    ).stdout
    frame = pd.read_csv(StringIO(csv))
    assert set(frame["smiles"]) == {"CCO", "CCN", "CCF"}
    assert frame.loc[frame["smiles"] == "CCN", "activity_measurements"].item() == "[]"
    assert frame.loc[frame["smiles"] == "CCF", "bioactivity_class"].tolist() == ["Inactive", "Inactive"]
    assert frame.loc[frame["smiles"] == "CCF", "standard_type"].tolist() == ["Ki", "IC50"]

    retained, _ = prepare_benchmark_frame(frame, one_hot_column="target_name")
    assert retained.loc[retained["smiles"] == "CCF", "bioactivity_class"].tolist() == ["Inactive", "Inactive"]
    # The CSV schema supplies measurement columns even for rows with blank cells.
    # A genuine blank measurement has no class-only provenance marker.
    frame = pd.concat([frame, pd.DataFrame(invalid)], ignore_index=True)
    retained, audit = prepare_benchmark_frame(frame, one_hot_column="target_name", activity_threshold_nm=500)
    assert retained[["target_name", "smiles", "bioactivity_class"]].values.tolist() == [
        ["T1", "CCN", "Active"], ["T1", "CCF", "Inactive"], ["T2", "CCF", "Inactive"],
    ]
    assert audit["conflicting_duplicate_groups"] == 1
    assert audit["conflicting_duplicate_rows"] == 2
    assert audit["invalid_activity_rows"] == 3
    assert audit["exclusion_counts"]["missing_activity"] == 1


def test_offline_reimport_rejects_incompatible_endpoint_provenance():
    ki = {**measurement("T1", "CCO", "=", 25), "standard_type": "Ki"}
    ic50 = {**measurement("T1", "OCC", "=", 50), "standard_type": "IC50"}
    curated, _ = curate_dataset([ki])
    with pytest.raises(ValueError, match="incompatible activity endpoints"):
        prepare_benchmark_frame(curated + [ic50], one_hot_column="target_name")
