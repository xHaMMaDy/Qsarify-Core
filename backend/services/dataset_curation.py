"""Real chemical curation for saved Target Modeling Workspace datasets."""

from __future__ import annotations

from collections.abc import Iterable, Iterator
from typing import Any, Mapping

from services.activity_curation import (
    LEGACY_ALIAS_COUNT,
    activity_target_identity,
    activity_threshold,
    curate_activity_records,
    finite_pic50,
    has_activity,
    normalize_activity_records,
)
from services.curation import curate_smiles


def curate_dataset(
    records: list[Mapping[str, Any]],
    *,
    threshold_nm: float | None = None,
    workspace_target_id: str | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    normalized, aliases = normalize_activity_records(records)
    curated, audit = curate_normalized_dataset(
        normalized, threshold_nm=threshold_nm, workspace_target_id=workspace_target_id,
    )
    return curated, {**audit, LEGACY_ALIAS_COUNT: aliases}


def curate_normalized_dataset(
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
    structural_only = []
    labels = []
    for row in class_only:
        if row.get("bioactivity_class") in ("Active", "Inactive"):
            labels.append(row)
        elif not measured or finite_pic50(row.get("pIC50")) is not None:
            structural_only.append(row)
        else:
            labels.append(row)
    target_column = "workspace_target_id"
    conflicting_groups: set[tuple[str | None, str]] = set()
    if measured or labels:
        curated, audit = curate_activity_records(
            measured, class_only_records=labels, target_column=target_column, conflicting_groups=conflicting_groups,
        )
        counts = audit["exclusion_counts"]
        excluded = counts["invalid_smiles"]
        missing_smiles = counts["missing_smiles"]
    retained_structural = 0
    for row in structural_only:
        smiles_value = row.get("original_smiles") or row.get("smiles") or row.get("canonical_smiles") or row.get("curated_smiles")
        if not isinstance(smiles_value, str) or not smiles_value.strip():
            missing_smiles += 1
            continue
        canonical = curate_smiles(smiles_value)
        if canonical is None:
            excluded += 1
            continue
        if (activity_target_identity(row, target_column), canonical) in conflicting_groups:
            continue
        curated.append({**row, "original_smiles": smiles_value, "smiles": canonical, "curated_smiles": canonical})
        retained_structural += 1
    input_observations = audit.get("input_observations", 0) + len(structural_only)
    retained_observations = audit.get("retained_observations", 0) + retained_structural
    return curated, {
        **audit,
        "input_records": len(records),
        "curated_records": len(curated),
        "input_observations": input_observations,
        "retained_observations": retained_observations,
        "excluded_source_observations": input_observations - retained_observations,
        "excluded_invalid": excluded,
        "excluded_missing_smiles": missing_smiles,
    }


def regression_response_rows(records: Iterable[Mapping[str, Any]]) -> Iterator[Mapping[str, Any]]:
    """Expand retained explicit responses after group-level label agreement."""
    for row in records:
        evidence = row.get("activity_class_evidence", []) if "activity_measurements" in row else []
        responses = [
            (value, source) for source in evidence
            if (value := finite_pic50(source.get("pIC50"))) is not None
        ]
        if not responses or (row.get("activity_measurements") and finite_pic50(row.get("pIC50")) is not None):
            yield row
        for value, source in sorted(responses, key=lambda response: response[0]):
            yield {**row, "pIC50": value, "molecule_chembl_id": source.get("molecule_chembl_id")}
