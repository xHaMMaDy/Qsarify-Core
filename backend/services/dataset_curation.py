"""Real chemical curation for saved Target Modeling Workspace datasets."""

from __future__ import annotations

import math
from typing import Any, Mapping

from services.activity_curation import activity_threshold, curate_activity_records, has_activity
from services.curation import curate_smiles


def curate_dataset(
    records: list[Mapping[str, Any]],
    *,
    threshold_nm: float | None = None,
    workspace_target_id: str | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    curated: list[dict[str, Any]] = []
    measured = []
    class_only = []
    audit = {}
    excluded = 0
    missing_smiles = 0
    for row in records:
        if workspace_target_id is not None:
            row = {**row, "workspace_target_id": workspace_target_id}
        if has_activity(row):
            if threshold_nm is not None and row.get("activity_threshold_nm") is None:
                row = {**row, "activity_threshold_nm": activity_threshold(threshold_nm)}
            measured.append(row)
        else:
            class_only.append(row)
    structural_only = class_only
    if measured:
        structural_only = []
        labels = []
        for row in class_only:
            if row.get("bioactivity_class") not in ("Active", "Inactive") and _has_finite_pic50(row):
                structural_only.append(row)
            else:
                labels.append(row)
        curated, audit = curate_activity_records(
            measured, class_only_records=labels, target_column="workspace_target_id",
        )
        counts = audit["exclusion_counts"]
        excluded = counts["invalid_smiles"]
        missing_smiles = counts["missing_smiles"]
    for row in structural_only:
        smiles_value = row.get("original_smiles") or row.get("smiles") or row.get("canonical_smiles") or row.get("curated_smiles")
        if not isinstance(smiles_value, str) or not smiles_value.strip():
            missing_smiles += 1
            continue
        canonical = curate_smiles(smiles_value)
        if canonical is None:
            excluded += 1
            continue
        curated.append({**row, "original_smiles": smiles_value, "smiles": canonical, "curated_smiles": canonical})
    return curated, {
        **audit,
        "input_records": len(records),
        "curated_records": len(curated),
        "excluded_invalid": excluded,
        "excluded_missing_smiles": missing_smiles,
    }


def _has_finite_pic50(row: Mapping[str, Any]) -> bool:
    value = row.get("pIC50")
    try:
        return not isinstance(value, bool) and math.isfinite(float(value))
    except (TypeError, ValueError, OverflowError):
        return False
