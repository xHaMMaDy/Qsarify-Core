"""Shared activity endpoint and compound aggregation for QSAR datasets."""

from __future__ import annotations

import json
import math
from collections import Counter
from statistics import median
from typing import Any, Mapping, NamedTuple, Sequence

from services.curation import curate_smiles

DEFAULT_ACTIVITY_THRESHOLD_NM = 10000.0
QUALIFIER_POLICY = "directional_bounds_v1"
AGGREGATION_POLICY = "target_canonical_smiles_agreement_exact_median_v1"
POINT_RELATIONS = {"=", "~"}
RELATION_ALIASES = {"\u2265": ">=", "\u2264": "<=", "\u2248": "~"}
PROVENANCE_FIELDS = ("activity_id", "molecule_chembl_id", "assay_chembl_id", "document_chembl_id")
ACTIVITY_FIELDS = ("standard_value", "standard_relation", "relation", "standard_units", "standard_type", "activity_measurements")


TARGET_IDENTITY_FIELDS = (
    "target_identity", "protein_id", "uniprot_id", "target_name",
    "chembl_target_id", "target_chembl_id", "target_key",
)
SOURCE_IDENTITY_FIELDS = PROVENANCE_FIELDS + TARGET_IDENTITY_FIELDS


class Observation(NamedTuple):
    row: Mapping[str, Any]
    original_smiles: Any
    source: dict[str, Any]
    label: str | None
    point: float | None
    threshold: float | None


def activity_policy_metadata() -> dict[str, str]:
    return {
        "qualifier_policy": QUALIFIER_POLICY,
        "aggregation_policy": AGGREGATION_POLICY,
        "duplicate_policy": "Require agreement among decisive labels per target and curated canonical SMILES; take the median of point measurements only.",
    }


def has_activity(row: Mapping[str, Any]) -> bool:
    """Detect measurement fields, including explicitly empty measurements."""
    return any(key in row for key in ACTIVITY_FIELDS)


def activity_measurements(row: Mapping[str, Any]) -> list[Mapping[str, Any]]:
    measurements = row.get("activity_measurements")
    if "activity_measurements" not in row or (measurements in (None, "") and "standard_value" in row):
        return [row]
    if isinstance(measurements, str):
        measurements = json.loads(measurements)
    if not isinstance(measurements, list) or not measurements or not all(
        isinstance(item, Mapping) for item in measurements
    ):
        raise ValueError("Invalid source measurements.")
    return measurements


def endpoint_identity(value: Any) -> str | None:
    return str(value).strip().casefold() if value is not None and str(value).strip() else None


def activity_threshold(value: Any) -> float:
    if value is None:
        return DEFAULT_ACTIVITY_THRESHOLD_NM
    try:
        threshold = float(value)
    except (TypeError, ValueError, OverflowError):
        raise ValueError("Activity threshold must be finite and positive.") from None
    if isinstance(value, bool) or not math.isfinite(threshold) or threshold <= 0:
        raise ValueError("Activity threshold must be finite and positive.")
    return threshold


def classify_activity(
    row: Mapping[str, Any], threshold_nm: float,
) -> tuple[str | None, float | None, str | None, str | None]:
    """Return label, point value, normalized qualifier, and exclusion reason.

    Under the configured policy, >= at the cutoff supports inactive even
    though equality is still possible; an exact measurement there is active.
    """
    relation = row.get("standard_relation")
    if relation is None or (isinstance(relation, str) and not relation.strip()):
        relation = row.get("relation")
    if "standard_relation" not in row and "relation" not in row and not any(
        row.get(key) is not None for key in PROVENANCE_FIELDS
    ):
        relation = "="  # Legacy generic numeric inputs without assay provenance.
    relation = relation.strip() if isinstance(relation, str) else None
    relation = RELATION_ALIASES.get(relation, relation)

    raw_value = row.get("standard_value")
    if raw_value is None or (isinstance(raw_value, str) and not raw_value.strip()):
        return None, None, relation, "missing_activity"
    try:
        value = float(raw_value)
    except (TypeError, ValueError, OverflowError):
        return None, None, relation, "invalid_activity"
    if not math.isfinite(value) or isinstance(raw_value, bool):
        return None, None, relation, "invalid_activity"
    if value <= 0:
        return None, None, relation, "non_positive_activity"
    units = row.get("standard_units")
    if units is not None and str(units).strip().lower() != "nm":
        return None, None, relation, "invalid_units"
    if relation in POINT_RELATIONS:
        return ("Active" if value <= threshold_nm else "Inactive"), value, relation, None
    if relation in {">", ">="}:
        return ("Inactive", None, relation, None) if value >= threshold_nm else (None, None, relation, "inconclusive_bound")
    if relation in {"<", "<="}:
        return ("Active", None, relation, None) if value <= threshold_nm else (None, None, relation, "inconclusive_bound")
    return None, None, relation, "unsupported_relation"


def annotate_activity_rows(
    records: list[dict[str, Any]], threshold_nm: float,
) -> list[dict[str, Any]]:
    """Annotate raw records for collection without collapsing assay provenance."""
    for row in records:
        label, point, relation, reason = classify_activity(row, threshold_nm)
        if row.get("standard_relation") in (None, ""):
            row["standard_relation"] = relation
        row["bioactivity_class"] = label
        row["pIC50"] = 9 - math.log10(point) if point is not None else None
        row["activity_threshold_nm"] = threshold_nm
        row["activity_label_reason"] = reason
    return records


def curate_activity_records(
    records: list[Mapping[str, Any]],
    *,
    class_only_records: Sequence[Mapping[str, Any]] = (),
    target_column: str | None = None,
    threshold_nm: float | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Apply one agreement rule to measurements and explicit classes per group."""
    counts = Counter(dict.fromkeys(
        ("missing_activity", "invalid_activity", "non_positive_activity", "invalid_units",
         "unsupported_relation", "inconclusive_bound", "missing_smiles", "invalid_smiles"),
        0,
    ))
    groups: dict[tuple[str | None, str], list[Observation]] = {}
    target_fields = (target_column, *TARGET_IDENTITY_FIELDS) if target_column else TARGET_IDENTITY_FIELDS
    thresholds = set()
    rows_after_activity = rows_after_smiles = invalid_labels = 0

    def original_structure(row: Mapping[str, Any]) -> Any:
        return row.get("original_smiles") or row.get("smiles") or row.get("canonical_smiles") or row.get("curated_smiles")

    def add_observation(item: Observation) -> None:
        nonlocal rows_after_smiles
        if not isinstance(item.original_smiles, str) or not item.original_smiles.strip():
            counts["missing_smiles"] += 1
            return
        smiles = curate_smiles(item.original_smiles)
        if smiles is None:
            counts["invalid_smiles"] += 1
            return
        target = None
        for field in target_fields:
            value = item.row.get(field)
            if value is not None and (identity := str(value).strip()):
                target = identity
                break
        rows_after_smiles += 1
        groups.setdefault((target, smiles), []).append(item)

    for row in class_only_records:
        label = row.get("bioactivity_class")
        if label not in ("Active", "Inactive"):
            invalid_labels += 1
            continue
        original = original_structure(row)
        source = {key: row[key] for key in SOURCE_IDENTITY_FIELDS if key in row}
        source.update(bioactivity_class=label, original_smiles=original)
        rows_after_activity += 1
        add_observation(Observation(row, original, source, label, None, None))

    for row in records:
        cutoff = activity_threshold(threshold_nm if threshold_nm is not None else row.get("activity_threshold_nm"))
        thresholds.add(cutoff)
        original = original_structure(row)
        try:
            measurements = activity_measurements(row)
        except ValueError:
            counts["invalid_activity_provenance"] += 1
            continue
        explicit_classes = row.get("activity_class_evidence")
        if explicit_classes not in (None, ""):
            try:
                if isinstance(explicit_classes, str):
                    explicit_classes = json.loads(explicit_classes)
                if not isinstance(explicit_classes, list) or not all(
                    isinstance(source, Mapping) and source.get("bioactivity_class") in ("Active", "Inactive")
                    for source in explicit_classes
                ):
                    raise ValueError("Invalid explicit class evidence.")
            except ValueError:
                invalid_labels += 1
                continue
            for source in explicit_classes:
                rows_after_activity += 1
                add_observation(Observation(row, original, dict(source), source["bioactivity_class"], None, None))
        for measurement in measurements:
            label, point, relation, reason = classify_activity(measurement, cutoff)
            if reason:
                counts[reason] += 1
                if reason != "inconclusive_bound":
                    continue
            rows_after_activity += 1
            source = {key: measurement[key] for key in SOURCE_IDENTITY_FIELDS if key in measurement}
            source.update(
                standard_value=float(measurement["standard_value"]),
                standard_relation=relation,
                standard_units=measurement.get("standard_units"),
            )
            standard_type = measurement.get("standard_type") or row.get("standard_type")
            if endpoint_identity(standard_type):
                source["standard_type"] = standard_type
            add_observation(Observation(row, original, source, label, point, cutoff))

    curated = []
    conflicts = ambiguous = conflict_rows = ambiguous_rows = duplicate_groups = duplicate_rows = 0
    for (_, smiles), group in groups.items():
        measurements = [item.source for item in group if item.threshold is not None]
        class_evidence = [item.source for item in group if item.threshold is None]
        endpoints = {endpoint_identity(source.get("standard_type")) for source in measurements} - {None}
        if len(endpoints) > 1:
            raise ValueError("A target-compound group contains incompatible activity endpoints.")
        labels = {item.label for item in group if item.label is not None}
        group_thresholds = {item.threshold for item in group if item.threshold is not None}
        if len(group_thresholds) > 1:
            raise ValueError("A target-compound group contains multiple activity thresholds.")
        if len(labels) > 1:
            conflicts += 1
            conflict_rows += len(group)
            continue
        if not labels:
            ambiguous += 1
            ambiguous_rows += len(group)
            continue
        duplicate_groups += int(len(group) > 1)
        duplicate_rows += len(group) - 1
        decisive = [item for item in group if item.label is not None]
        representative = next((item for item in decisive if item.threshold is not None), decisive[0])
        record = dict(representative.row)
        record.update(smiles=smiles, curated_smiles=smiles, original_smiles=representative.original_smiles)
        if not measurements:
            curated.append(record)
            continue
        measured = [item.point for item in group if item.point is not None]
        point = median(measured) if measured else None
        relations = sorted({item["standard_relation"] for item in measurements})
        record.pop("label", None)
        record.update(
            standard_value=point,
            standard_relation=relations[0] if len(relations) == 1 else None,
            standard_relations=relations,
            activity_measurements=measurements,
            activity_threshold_nm=next(iter(group_thresholds)),
            activity_label_reason=None,
            bioactivity_class=representative.label,
            pIC50=9 - math.log10(point) if point is not None else None,
        )
        if class_evidence:
            record["activity_class_evidence"] = class_evidence
        else:
            record.pop("activity_class_evidence", None)
        if endpoints:
            record["standard_type"] = next(source["standard_type"] for source in measurements if "standard_type" in source)
        curated.append(record)

    configured_cutoff = next(iter(thresholds)) if len(thresholds) == 1 else None
    audit = {
        **activity_policy_metadata(),
        "activity_threshold_nm": configured_cutoff,
        "input_rows": len(records) + len(class_only_records),
        "invalid_label_rows": invalid_labels,
        "invalid_activity_rows": sum(counts[key] for key in ("missing_activity", "invalid_activity", "non_positive_activity")),
        "invalid_smiles_rows": counts["missing_smiles"] + counts["invalid_smiles"],
        "rows_after_activity_filter": rows_after_activity,
        "rows_after_smiles_filter": rows_after_smiles,
        "groups_before_label_exclusions": len(groups),
        "duplicate_groups_collapsed": duplicate_groups,
        "duplicate_rows_collapsed": duplicate_rows,
        "conflicting_duplicate_groups": conflicts,
        "conflicting_duplicate_rows": conflict_rows,
        "ambiguous_groups_dropped": ambiguous,
        "ambiguous_rows_dropped": ambiguous_rows,
        "exclusion_counts": dict(counts),
    }
    if len(thresholds) > 1:
        audit["activity_thresholds_nm"] = sorted(thresholds)
    return curated, audit

