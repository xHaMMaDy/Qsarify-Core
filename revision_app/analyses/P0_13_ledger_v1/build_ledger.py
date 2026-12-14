"""Verify three pinned aggregates. Print strict JSON, never write source files."""
import hashlib
import json
import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
Q = "backend/experiments/b1-activity-qualifiers/bindingdb/target_model_evidence.json"
PINS = {
    Q: "f4d375ca7f9b281064d56eba2b76551ade5662e25996ed91a06b8e103ffc3d8a",
    "backend/experiments/b8-refit/diagnostics-seed-42/applicability_domain_performance.json":
        "d582081fa2981d926c4d37000dc997b84b76189a99b40e8f4c5eda743e9621e1",
    "experiments/case-study-2026-08-16/validation-diagnostics/applicability_domain_performance.json":
        "ae6bdebc448363df83ff06a820b459627221b640541ae43ebd1ffc225c162e71",
}


def source(path):
    data = (ROOT / path).read_bytes()
    if hashlib.sha256(data).hexdigest() != PINS[path]:
        raise ValueError(f"Source digest mismatch for {path}")
    return json.loads(data)


def rates(counts):
    tn, fp, fn, tp = counts
    a, b, c, d = tn + fp, fn + tp, tn + fn, fp + tp
    return {
        "accuracy": ((tn + tp) / (a + b), None),
        "recall": (tp / b, None) if b else (None, "NO_ACTUAL_ACTIVE"),
        "specificity": (tn / a, None) if a else (None, "NO_ACTUAL_INACTIVE"),
        "precision": (tp / d, None) if d else (None, "NO_PREDICTED_ACTIVE"),
        "f1": (2 * tp / (b + d), None) if b + d else (None, "NO_ACTUAL_OR_PREDICTED_ACTIVE"),
        "balanced_accuracy": ((tn / a + tp / b) / 2, None) if a and b else (None, "ONE_CLASS_TRUTH"),
        "mcc": ((tn * tp - fp * fn) / math.sqrt(a * b * c * d), None)
        if a * b * c * d else (None, "ONE_CLASS_TRUTH" if not a * b else "CONSTANT_PREDICTIONS"),
    }


def agrees(counts, metrics):
    return all(math.isclose(metrics[key], value, abs_tol=1e-12, rel_tol=0)
               for key, (value, _) in rates(counts).items() if key in metrics and value is not None)


def infer_stratum(panel):
    """Enumerate counts only. Use n, correct count and defined archived rates."""
    n, metrics = panel["n"], panel["metrics"]
    correct = round(n * metrics["accuracy"])
    candidates = []
    for tn in range(correct + 1):
        for fp in range(n - correct + 1):
            counts = (tn, fp, n - correct - fp, correct - tn)
            if agrees(counts, metrics):
                candidates.append(counts)
    if len(candidates) != 1:
        raise ValueError(f"Nonunique aggregate support for n={n}: {len(candidates)} candidates")
    return candidates[0]


def build():
    changes, intervals, zeros, panels = [], [], [], []

    def record(path, pointer, counts, provenance, metrics):
        tn, fp, fn, tp = counts
        if not agrees(counts, metrics):
            raise ValueError(f"Scalar mismatch at {pointer}")
        base = dict(source=path, sha256=PINS[path], count_origin=provenance,
                    matrix=[[tn, fp], [fn, tp]], n=sum(counts))
        absent = sorted(rates(counts).keys() - metrics.keys())
        panels.append(dict(**base, pointer=pointer, absent_fields=absent))
        for key, (supported, reason) in rates(counts).items():
            if key in absent:
                continue
            prior = metrics[key]
            entry = dict(**base, field=pointer + "/" + key, prior=prior, supported=supported, reason=reason)
            if reason and prior is not None:
                changes.append(entry)
            if supported == 0 and prior == 0:
                zeros.append(entry)
            bounds = metrics.get("bootstrap_confidence_intervals", {}).get(key)
            if reason and bounds is not None:
                intervals.append(dict(entry, field=pointer + "/bootstrap_confidence_intervals/" + key,
                                      prior=bounds, action="SUPPRESS_ONLY"))

    for target, profile in source(Q)["profiles"].items():
        ext = profile["external_validation"]
        pointer = f"/profiles/{target}/external_validation"
        metrics = ext["metrics"]
        matrix = metrics["confusion_matrix"]
        origin = "archived_matrix"
        if len(matrix) == 1:
            if matrix != [[ext["rows"]]] or ext["class_distribution"] != {"1": ext["rows"]}:
                raise ValueError("Ambiguous one-class aggregate")
            matrix = [[0, 0], [0, ext["rows"]]]
            origin = "archived_1x1_with_active_truth_margin"
        counts = tuple(matrix[0] + matrix[1])
        if sum(counts) != ext["rows"] or any(
            sum(row) != ext["class_distribution"].get(str(i), 0) for i, row in enumerate(matrix)
        ):
            raise ValueError(target)
        record(Q, pointer + "/metrics", counts, origin, metrics)
        parts = []
        for status, panel in ext["applicability_domain"]["performance_by_status"].items():
            part = infer_stratum(panel)
            parts.append(part)
            record(Q, pointer + "/applicability_domain/performance_by_status/" + status + "/metrics",
                   part, "inferred_unique_aggregate_counts", panel["metrics"])
        if tuple(map(sum, zip(*parts))) != counts:
            raise ValueError(f"Strata do not sum to target {target}")

    for path in PINS:
        if path == Q:
            continue
        for group, metrics in source(path).items():
            matrix = metrics["confusion_matrix"]
            if ([sum(row) for row in matrix] != [metrics["inactive"], metrics["active"]]
                    or metrics["inactive"] + metrics["active"] != metrics["n"]):
                raise ValueError(group)
            record(path, "/" + group, tuple(matrix[0] + matrix[1]), "archived_matrix", metrics)

    summary = {
        path: {label: sum(row["source"] == path for row in rows) for label, rows in (
            ("panels", panels), ("scalar_changes", changes), ("retained_zeros", zeros),
            ("unsupported_intervals", intervals))}
        for path in PINS
    }
    if [(s["panels"], s["scalar_changes"], s["unsupported_intervals"]) for s in summary.values()] != [
        (18, 16, 3), (15, 4, 0), (15, 1, 0)
    ]:
        raise ValueError(summary)
    return {
        "schema": "P0-13-ledger-v1", "policy_version": "P0-13-v1",
        "orientation": "Truth rows, prediction columns. Both axes Inactive (0), Active (1).",
        "scope": "Historical aggregate support only. No ordered calls, score replay, sensitivity or new bounds.",
        "summary": summary, "panels": panels, "scalar_changes": changes,
        "unsupported_intervals": intervals, "retained_zeros": zeros,
    }


if __name__ == "__main__":
    payload = json.dumps(build(), allow_nan=False, sort_keys=True, indent=2) + "\n"
    if sys.argv[1:] == ["--check"]:
        if (HERE / "corrections.json").read_bytes() != payload.encode():
            raise SystemExit("Ledger differs")
        print("Ledger reproduced", hashlib.sha256(payload.encode()).hexdigest())
    elif not sys.argv[1:]:
        sys.stdout.buffer.write(payload.encode())
    else:
        raise SystemExit("Use no arguments for stdout, or --check")
