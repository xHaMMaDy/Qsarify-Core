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

_LEGACY_LABEL = "label"
LEGACY_ALIAS_COUNT = "legacy_label_aliases_normalized"
_RECONCILED_FIELDS = {
    _LEGACY_LABEL, "smiles", "curated_smiles", "original_smiles", "bioactivity_class", "pIC50",
    "activity_measurements", "activity_class_evidence",
}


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
    # Curated class-only groups explicitly carry zero measurements and
    # separately record the observations that supplied their class.
    if not isinstance(measurements, list) or (not measurements and not row.get("activity_class_evidence")) or not all(
        isinstance(item, Mapping) for item in measurements
    ):
        raise ValueError("Invalid source measurements.")
    return measurements


def endpoint_identity(value: Any) -> str | None:
    return str(value).strip().casefold() if value is not None and str(value).strip() else None


def activity_target_identity(row: Mapping[str, Any], target_column: str | None) -> str | None:
    fields = (target_column, *TARGET_IDENTITY_FIELDS) if target_column else TARGET_IDENTITY_FIELDS
    for field in fields:
        value = row.get(field)
        if value is not None and (identity := str(value).strip()):
            return identity
    return None


def finite_pic50(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    try:
        response = float(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return response if math.isfinite(response) else None


def normalize_activity_records(
    records: Sequence[Mapping[str, Any]], *, task_type: str | None = None,
) -> tuple[list[Mapping[str, Any]], int]:
    """Translate aliases using stored evidence or a fixed input schema's task type."""
    normalized = []
    aliases = 0
    for index, row in enumerate(records, start=1):
        item = dict(row)
        location = f"Record {index}"
        evidence_fields = {}
        for field in ("activity_class_evidence", "activity_measurements"):
            evidence = item.get(field)
            serialized = isinstance(evidence, str)
            if serialized:
                try:
                    evidence = json.loads(evidence)
                except ValueError:
                    continue  # Curation reports malformed provenance.
            if not isinstance(evidence, list):
                continue
            normalized_evidence = []
            for source_index, source in enumerate(evidence, start=1):
                if isinstance(source, Mapping):
                    source = dict(source)
                    schema_task = "classification" if field == "activity_class_evidence" else task_type
                    aliases += _normalize_activity_alias(source, schema_task, f"{location}, {field} {source_index}")
                normalized_evidence.append(source)
            evidence_fields[field] = normalized_evidence
            item[field] = json.dumps(normalized_evidence) if serialized else normalized_evidence
        class_evidence = [
            source for source in evidence_fields.get("activity_class_evidence", []) if isinstance(source, Mapping)
        ]
        aliases += _normalize_activity_alias(
            item, task_type, location, class_evidence=class_evidence,
            class_only_envelope=bool(class_evidence) and evidence_fields.get("activity_measurements") == [],
        )
        normalized.append(item)
    return normalized, aliases


def _normalize_activity_alias(
    item: dict[str, Any], task_type: str | None, location: str, *,
    class_evidence: Sequence[Mapping[str, Any]] = (), class_only_envelope: bool = False,
) -> int:
    legacy = item.get(_LEGACY_LABEL)
    if legacy is None or (isinstance(legacy, str) and not legacy.strip()):
        item.pop(_LEGACY_LABEL, None)
        return 0

    response = finite_pic50(legacy)
    explicit_class = item.get("bioactivity_class")
    explicit_response = finite_pic50(item.get("pIC50"))
    stored_classes = [source.get("bioactivity_class") for source in class_evidence]
    stored_responses = [
        value for source in class_evidence if (value := finite_pic50(source.get("pIC50"))) is not None
    ] if class_only_envelope else []
    legacy_class = legacy.strip().capitalize() if isinstance(legacy, str) else None
    if legacy_class not in ("Active", "Inactive"):
        legacy_class = None
        if response in (0, 1):
            if any(value in ("Active", "Inactive") for value in (explicit_class, *stored_classes)):
                legacy_class = "Active" if response == 1 else "Inactive"
            elif explicit_response is None and not stored_responses:
                if task_type != "classification":
                    raise ValueError(
                        f"{location} has an ambiguous binary legacy label. Use explicit bioactivity_class or pIC50."
                    )
                legacy_class = "Active" if response == 1 else "Inactive"

    if legacy_class is not None:
        if explicit_class not in (None, "", legacy_class) or any(
            value in ("Active", "Inactive") and value != legacy_class for value in stored_classes
        ):
            raise ValueError(
                f"{location} has conflicting bioactivity_class and legacy label values. Correct or remove the legacy label."
            )
        item["bioactivity_class"] = legacy_class
    elif response is None:
        raise ValueError(f"{location} has an invalid legacy label. Use bioactivity_class or a finite pIC50.")
    else:
        if (explicit_response is not None and explicit_response != response) or (
            stored_responses and response not in stored_responses
        ):
            raise ValueError(
                f"{location} has conflicting pIC50 and legacy label values. Correct or remove the legacy label."
            )
        if not has_activity(item) or (class_only_envelope and not stored_responses):
            # Older class-only groups can carry a response on the outer record.
            item["pIC50"] = response
    del item[_LEGACY_LABEL]
    return 1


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
    conflicting_groups: set[tuple[str | None, str]] | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Apply one agreement rule to measurements and explicit classes per group."""
    counts = Counter(dict.fromkeys(
        ("missing_activity", "invalid_activity", "non_positive_activity", "invalid_units",
         "unsupported_relation", "inconclusive_bound", "missing_smiles", "invalid_smiles"),
        0,
    ))
    groups: dict[tuple[str | None, str], list[Observation]] = {}
    thresholds = set()
    rows_after_activity = rows_after_smiles = invalid_labels = 0
    input_observations = len(class_only_records)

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
        target = activity_target_identity(item.row, target_column)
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
        response = finite_pic50(row.get("pIC50"))
        if response is not None:
            source["pIC50"] = response
        rows_after_activity += 1
        add_observation(Observation(row, original, source, label, None, None))

    for row in records:
        original = original_structure(row)
        try:
            measurements = activity_measurements(row)
        except ValueError:
            input_observations += 1
            counts["invalid_activity_provenance"] += 1
            continue
        explicit_classes = row.get("activity_class_evidence")
        if explicit_classes not in (None, ""):
            if isinstance(explicit_classes, str):
                try:
                    explicit_classes = json.loads(explicit_classes)
                except ValueError:
                    explicit_classes = None
            class_count = len(explicit_classes) if isinstance(explicit_classes, list) else 0
            if not isinstance(explicit_classes, list) or (not measurements and not explicit_classes) or not all(
                isinstance(source, Mapping) and source.get("bioactivity_class") in ("Active", "Inactive")
                for source in explicit_classes
            ):
                input_observations += (len(measurements) + class_count) or 1
                invalid_labels += 1
                continue
            if not measurements and explicit_classes:
                legacy_response = finite_pic50(row.get("pIC50"))
                if legacy_response is not None and not any(
                    finite_pic50(source.get("pIC50")) is not None for source in explicit_classes
                ):
                    # Earlier class-only exports stored the first observation's response on the group row.
                    explicit_classes = [{**explicit_classes[0], "pIC50": legacy_response}, *explicit_classes[1:]]
            for source in explicit_classes:
                rows_after_activity += 1
                explicit_source = {
                    key: source[key] for key in (*SOURCE_IDENTITY_FIELDS, "bioactivity_class", "original_smiles", "pIC50")
                    if key in source
                }
                add_observation(Observation(row, original, explicit_source, source["bioactivity_class"], None, None))
            input_observations += class_count
        input_observations += len(measurements)
        if not measurements:
            continue
        cutoff = activity_threshold(threshold_nm if threshold_nm is not None else row.get("activity_threshold_nm"))
        thresholds.add(cutoff)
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
    retained_observations = 0
    for (target, smiles), group in groups.items():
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
            if conflicting_groups is not None:
                conflicting_groups.add((target, smiles))
            continue
        if not labels:
            ambiguous += 1
            ambiguous_rows += len(group)
            continue
        duplicate_groups += int(len(group) > 1)
        duplicate_rows += len(group) - 1
        retained_observations += len(group)
        decisive = [item for item in group if item.label is not None]
        representative = next((item for item in decisive if item.threshold is not None), decisive[0])
        record = {
            **{key: representative.row[key] for key in representative.row if key not in _RECONCILED_FIELDS},
            "smiles": smiles,
            "curated_smiles": smiles,
            "original_smiles": representative.original_smiles,
            "bioactivity_class": representative.label,
            "activity_measurements": measurements,
        }
        if class_evidence:
            record["activity_class_evidence"] = class_evidence
        if not measurements:
            responses = [value for source in class_evidence if (value := finite_pic50(source.get("pIC50"))) is not None]
            if len(responses) == 1:
                record["pIC50"] = responses[0]
            curated.append(record)
            continue
        measured = [item.point for item in group if item.point is not None]
        point = median(measured) if measured else None
        relations = sorted({item["standard_relation"] for item in measurements})
        record.update(
            standard_value=point,
            standard_relation=relations[0] if len(relations) == 1 else None,
            standard_relations=relations,
            activity_threshold_nm=next(iter(group_thresholds)),
            activity_label_reason=None,
            pIC50=9 - math.log10(point) if point is not None else None,
        )
        if endpoints:
            record["standard_type"] = next(source["standard_type"] for source in measurements if "standard_type" in source)
        curated.append(record)

    configured_cutoff = next(iter(thresholds)) if len(thresholds) == 1 else None
    audit = {
        **activity_policy_metadata(),
        "activity_threshold_nm": configured_cutoff,
        "input_rows": len(records) + len(class_only_records),
        "input_observations": input_observations,
        "retained_observations": retained_observations,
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

