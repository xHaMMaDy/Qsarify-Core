"""Restore archived qualifiers and reconcile old and corrected class counts."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd

from run_benchmark import DEFAULT_ACTIVITY_THRESHOLD_NM, canonical_smiles, portable_project_path, prepare_benchmark_frame, sha256_file

JOIN_KEY = ["target_name", "activity_id"]
GROUP_KEY = ["target_name", "smiles"]


def restore_qualifiers(pooled: pd.DataFrame, provenance: pd.DataFrame) -> pd.DataFrame:
    columns = JOIN_KEY + ["molecule_chembl_id", "standard_value", "standard_units", "standard_relation"]
    resolved = pooled.merge(
        provenance[columns], how="left", on=JOIN_KEY, validate="one_to_one",
        suffixes=("", "_provenance"), indicator=True,
    )
    if not resolved["_merge"].eq("both").all():
        raise ValueError("The provenance archive does not cover the full pooled input.")
    for name in ("molecule_chembl_id", "standard_value", "standard_units"):
        original, restored = resolved[name], resolved[f"{name}_provenance"]
        if not (original.eq(restored).fillna(False) | (original.isna() & restored.isna())).all():
            raise ValueError(f"Archived provenance disagrees on {name}.")
    return resolved[pooled.columns.tolist() + ["standard_relation"]]


def legacy_labels(frame: pd.DataFrame, threshold: float) -> tuple[pd.Series, dict]:
    """Reproduce the archived benchmark's numeric-only median for comparison."""
    valid_label = frame["bioactivity_class"].isin(["Active", "Inactive"])
    values = pd.to_numeric(frame["standard_value"], errors="coerce")
    valid_activity = np.isfinite(values) & (values > 0)
    retained = frame.loc[valid_label & valid_activity, GROUP_KEY].copy()
    retained["value"] = values.loc[retained.index]
    retained["smiles"] = retained["smiles"].map(canonical_smiles)
    retained = retained.dropna(subset=["smiles"])
    medians = retained.groupby(GROUP_KEY, sort=False)["value"].median()
    return medians.le(threshold).map({True: "Active", False: "Inactive"}), {
        "input_rows": len(frame),
        "rows_after_activity_filter": int((valid_label & valid_activity).sum()),
        "rows_after_smiles_filter": len(retained),
    }


def reconcile(frame: pd.DataFrame) -> dict:
    old, legacy_audit = legacy_labels(frame, DEFAULT_ACTIVITY_THRESHOLD_NM)
    clean, audit = prepare_benchmark_frame(frame, one_hot_column="target_name")
    new = clean.set_index(GROUP_KEY)["bioactivity_class"]
    paired = pd.DataFrame({"before": old, "after": new}).fillna("Excluded")

    transitions = {}
    for name, group in [("Total", paired), *paired.groupby(level="target_name", sort=True)]:
        table = pd.crosstab(group["before"], group["after"])
        transitions[name] = {
            before: {after: int(count) for after, count in row.items()}
            for before, row in table.to_dict(orient="index").items()
        }
    return {
        "before": {**legacy_audit, "groups": len(old), "classes": old.value_counts().to_dict()},
        "after": {**audit, "groups": len(new), "classes": new.value_counts().to_dict()},
        "label_transitions": transitions,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pooled", type=Path, required=True)
    parser.add_argument("--provenance", type=Path, required=True)
    parser.add_argument("--external", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    pooled, provenance, external = (
        pd.read_csv(path, low_memory=False) for path in (args.pooled, args.provenance, args.external)
    )
    restored = restore_qualifiers(pooled, provenance)
    args.output.mkdir(parents=True, exist_ok=True)
    restored_path = args.output / "pooled_with_relations.csv"
    restored.to_csv(restored_path, index=False)
    evidence = {
        "inputs": {
            name: {"path": portable_project_path(path), "sha256": sha256_file(path)}
            for name, path in (("pooled", args.pooled), ("provenance", args.provenance), ("external", args.external))
        },
        "pooled_join": {
            "key": JOIN_KEY,
            "matched_rows": len(restored),
            "path": portable_project_path(restored_path),
            "sha256": sha256_file(restored_path),
        },
        "table_3_pooled": reconcile(restored),
        "table_4_chembl": reconcile(provenance),
        "table_4_bindingdb": reconcile(external),
    }
    (args.output / "label_reconciliation.json").write_text(json.dumps(evidence, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()

