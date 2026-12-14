"""Shared classification metrics for benchmark and live training results."""

from __future__ import annotations

import json
import math
from collections import Counter
from collections.abc import Mapping, Set
from fractions import Fraction
from numbers import Real
from typing import Any

import numpy as np
from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    matthews_corrcoef,
    precision_score,
    recall_score,
    f1_score,
    confusion_matrix,
)


def calculate_classification_metrics(y_true, y_pred) -> dict[str, float]:
    """Return prevalence-aware binary classification metrics."""

    matrix = confusion_matrix(y_true, y_pred, labels=[0, 1])
    true_negative, false_positive = int(matrix[0, 0]), int(matrix[0, 1])
    specificity = (
        float(true_negative / (true_negative + false_positive))
        if true_negative + false_positive
        else 0.0
    )

    return {
        "accuracy": float(accuracy_score(y_true, y_pred)),
        "balanced_accuracy": float(balanced_accuracy_score(y_true, y_pred)),
        "precision": float(precision_score(y_true, y_pred, zero_division=0)),
        "recall": float(recall_score(y_true, y_pred, zero_division=0)),
        "f1": float(f1_score(y_true, y_pred, zero_division=0)),
        "mcc": float(matthews_corrcoef(y_true, y_pred)),
        "specificity": specificity,
    }


# The legacy helper above remains the interface for unmigrated consumers.
POLICY_VERSION = "P0-13-v1"
METRICS = (
    "prevalence", "accuracy", "recall", "specificity", "precision", "f1",
    "balanced_accuracy", "mcc", "roc_auc", "pr_auc",
)


class SupportPolicyError(ValueError):
    """An input error with a stable machine-readable code."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def _labels(values, code="INVALID_LABELS") -> np.ndarray:
    # Check each original scalar before NumPy can coerce mixed booleans to 0/1.
    if (isinstance(values, (str, bytes, Mapping, Set))
            or getattr(values, "ndim", 1) != 1 or np.ma.is_masked(values)):
        raise SupportPolicyError(code, "Expected an ordered binary vector")
    try:
        items = list(values)
        if any(not isinstance(x, Real) or isinstance(x, (bool, np.timedelta64))
               or x not in (0, 1) for x in items):
            raise ValueError
        return np.asarray(items, dtype=int)
    except (TypeError, ValueError, OverflowError):
        raise SupportPolicyError(code, "Expected numeric binary labels 0 and 1") from None


def _active_scores(values, n, class_order):
    """Return (P(Active), None) or (None, score-specific reason)."""
    if values is None:
        return None, "MISSING_PROBABILITIES"
    invalid = (None, "INVALID_PROBABILITIES")
    if np.ma.is_masked(values):
        return invalid
    try:
        # Object conversion preserves mixed Python scalar types for validation.
        raw = np.asarray(values, dtype=None if isinstance(values, np.ndarray) else object)
        if raw.shape not in ((n,), (n, 2)):
            return invalid
        # A Fraction just outside [0, 1] can become exactly 0 or 1 in
        # binary64. Defer the range error until after matrix order checks.
        in_range = True
        for x in raw.flat:
            if not isinstance(x, Real) or isinstance(x, (bool, np.timedelta64)):
                return invalid
            if not 0 <= x <= 1:
                in_range = False
        with np.errstate(over="ignore", invalid="ignore"):
            scores = raw.astype(float, copy=False)
    except (TypeError, ValueError, OverflowError):
        return invalid
    if scores.ndim == 2:
        if class_order is None:
            return None, "MISSING_CLASS_ORDER"
        try:
            order = _labels(class_order, "INVALID_CLASS_ORDER").tolist()
        except SupportPolicyError as exc:
            return None, exc.code
        if len(order) != 2:
            return None, "INVALID_CLASS_ORDER"
        if order != [0, 1]:
            return None, "CLASS_ORDER_MISMATCH"
    if not in_range or not np.isfinite(scores).all() or np.any(scores < 0) or np.any(scores > 1):
        return invalid
    if scores.ndim == 1:
        return scores, None
    if not np.allclose(scores.sum(axis=1), 1.0, atol=1e-8, rtol=1e-5):
        return invalid
    return scores[:, 1], None


def _panel(y_true, y_pred, y_score, class_order):
    truth, pred = _labels(y_true), _labels(y_pred)
    if len(truth) != len(pred):
        raise SupportPolicyError("LENGTH_MISMATCH", "Truth and predictions must align")
    scores, reason = _active_scores(y_score, len(truth), class_order)
    return truth, pred, scores, reason


def _average_precision(tp, added_tp, ends) -> Fraction:
    """Sum exact positive-block contributions, preserving equality across draws."""
    # Each positive before the first false positive contributes one.
    perfect = int(added_tp[tp == ends].sum())
    blocks = (added_tp > 0) & (tp < ends)
    terms = [Fraction(perfect)]
    terms.extend(
        Fraction(count * hits, rank)
        for count, hits, rank in zip(added_tp[blocks].tolist(), tp[blocks].tolist(),
                                     ends[blocks].tolist())
    )
    # Reduce in batches so large rankings don't add every small term to
    # an ever-growing common denominator.
    while len(terms) > 1:
        terms = [sum(terms[i:i + 32]) for i in range(0, len(terms), 32)]
    return terms[0] / int(tp[-1])


def _discrimination(truth, scores, include_curves):
    """Evaluate complete tie blocks so points and curves share thresholds."""
    order = np.argsort(-scores)
    ranked = scores[order]
    ends = np.flatnonzero(np.r_[ranked[:-1] != ranked[1:], True]) + 1
    tp = np.cumsum(truth[order])[ends - 1]
    fp = ends - tp
    positives, negatives = int(tp[-1]), int(fp[-1])
    # At each threshold a negative loses to earlier positives and ties with
    # positives in its own block. Count half-wins in integer units.
    added_tp = np.diff(tp, prepend=0)
    twice_wins = np.dot(np.diff(fp, prepend=0), 2 * tp - added_tp)
    auc = int(twice_wins) / (2 * positives * negatives)
    ap = _average_precision(tp, added_tp, ends)
    curves = {}
    if include_curves:
        precision = tp / ends
        thresholds = ranked[ends - 1]
        recall = tp / positives
        curves["roc_curve"] = {
            "fpr": [0.0, *(fp / negatives).tolist()], "tpr": [0.0, *recall.tolist()],
            "thresholds": [None, *thresholds.tolist()],
            "origin_threshold_reason": "ABOVE_MAXIMUM_SCORE",
        }
        curves["pr_curve"] = {
            "precision": [*precision[::-1].tolist(), 1.0],
            "recall": [*recall[::-1].tolist(), 0.0],
            "thresholds": thresholds[::-1].tolist(),
        }
        curves["curve_reasons"] = {}
    return auc, ap, curves


def _points(truth, pred, scores, score_reason, *, include_curves=False):
    n = len(truth)
    tn, fp, fn, tp = np.bincount(2 * truth + pred, minlength=4).tolist()
    negative, positive = tn + fp, fn + tp
    called_negative, called_positive = tn + fn, fp + tp
    metrics = dict.fromkeys(METRICS)
    reasons = {}
    for key, numerator, denominator, reason in (
        ("prevalence", positive, n, "NO_EVALUABLE_ROWS"),
        ("accuracy", tn + tp, n, "NO_EVALUABLE_ROWS"),
        ("recall", tp, positive, "NO_ACTUAL_ACTIVE"),
        ("specificity", tn, negative, "NO_ACTUAL_INACTIVE"),
        ("precision", tp, called_positive, "NO_PREDICTED_ACTIVE"),
        ("f1", 2 * tp, positive + called_positive, "NO_ACTUAL_OR_PREDICTED_ACTIVE"),
    ):
        if denominator:
            metrics[key] = numerator / denominator
        else:
            reasons[key] = reason

    if not (negative and positive):
        reasons["balanced_accuracy"] = reasons["mcc"] = "ONE_CLASS_TRUTH"
        score_reason = score_reason or "ONE_CLASS_TRUTH"
    else:
        # Form one integer ratio before rounding so equivalent draws agree.
        metrics["balanced_accuracy"] = (tp * negative + tn * positive) / (2 * negative * positive)
        if called_negative and called_positive:
            determinant = tn * tp - fp * fn
            margins = negative * positive * called_negative * called_positive
            metrics["mcc"] = math.copysign(math.sqrt(determinant**2 / margins), determinant)
        else:
            reasons["mcc"] = "CONSTANT_PREDICTIONS"
    curves = {}
    if score_reason:
        reasons["roc_auc"] = reasons["pr_auc"] = score_reason
        if include_curves:
            curves = {"roc_curve": None, "pr_curve": None,
                      "curve_reasons": dict.fromkeys(("roc_curve", "pr_curve"), score_reason)}
    else:
        metrics["roc_auc"], metrics["pr_auc"], curves = _discrimination(truth, scores, include_curves)

    if not n:
        status = "NO_EVALUABLE_ROWS"
    elif not negative:
        status = "ONE_CLASS_ACTIVE"
    elif not positive:
        status = "ONE_CLASS_INACTIVE"
    elif min(negative, positive) == 1:
        status = "SINGLETON_MINORITY"
    else:
        status = "COMPLETED"
    eligible = n >= 30 and min(negative, positive) >= 10
    return {
        "policy_version": POLICY_VERSION, "status": status, "n": n,
        "counts": {"actual": {"0": negative, "1": positive},
                   "predicted": {"0": called_negative, "1": called_positive}},
        "confusion_matrix": [[tn, fp], [fn, tp]],
        "metrics": metrics, "metric_reasons": reasons, "eligible": eligible,
        "eligibility_reason": None if eligible else "INSUFFICIENT_CLASS_COVERAGE",
        **curves,
    }


def evaluate_binary(y_true, y_pred, y_score=None, *, class_order=None,
                    include_curves=False) -> dict[str, Any]:
    """Describe aligned observations with truth rows and prediction columns.

    Both axes use Inactive (0), Active (1). A vector is P(Active). Matrices
    require explicit [0, 1] class order. Original scores must lie in [0, 1].
    Ranking, ties and curve thresholds use binary64, so higher-precision
    values that convert to the same float tie. Unsupported metrics are None with a
    matching metric_reasons entry. pr_auc is non-interpolated average precision.
    The coverage flag is independent of point support and training success.
    """
    panel = _panel(y_true, y_pred, y_score, class_order)
    result = _points(*panel, include_curves=include_curves)
    if result["metrics"]["pr_auc"] is not None:
        result["metrics"]["pr_auc"] = float(result["metrics"]["pr_auc"])
    return result


def failed_binary_evaluation() -> dict[str, Any]:
    """Explicit failed-fit record. No labels were evaluated or imputed."""
    result = evaluate_binary([], [])
    result.update(status="TRAINING_FAILED", eligibility_reason="TRAINING_FAILED",
                  metric_reasons=dict.fromkeys(METRICS, "TRAINING_FAILED"))
    return result


def check_split_feasibility(y_true, *, test_size=0.2, random_state=42) -> dict[str, Any]:
    """Check a requested stratified split independently of point evaluation."""
    from sklearn.model_selection import train_test_split

    truth = _labels(y_true)
    n = len(truth)
    if not isinstance(test_size, Real) or not 0 < test_size < 1:
        raise ValueError("test_size must be between zero and one")
    test_size = float(test_size)

    def counts(labels):
        inactive, active = np.bincount(labels, minlength=2).tolist()
        return {"0": inactive, "1": active}

    train = counts(truth)
    test = {"0": 0, "1": 0}
    test_n = math.ceil(n * test_size)
    reason = None
    if not n:
        reason = "NO_EVALUABLE_ROWS"
    elif min(train.values()) == 0:
        reason = "ONE_CLASS_TRAINING"
    elif min(train.values()) == 1:
        reason = "SINGLETON_MINORITY"
    elif min(test_n, n - test_n) < 2:
        train = test.copy()
        reason = "PARTITION_TOO_SMALL"
    else:
        try:
            train_y, test_y = train_test_split(
                truth, test_size=test_size, random_state=random_state, stratify=truth,
            )
        except ValueError:
            train = test.copy()
            reason = "PARTITION_ERROR"
        else:
            train, test = counts(train_y), counts(test_y)
            if not min(test.values()):
                reason = "ONE_CLASS_TEST"
            elif not min(train.values()):
                reason = "ONE_CLASS_TRAINING"
    return {"status": "INFEASIBLE_SPLIT" if reason else "FEASIBLE", "reason": reason,
            "n": n, "test_size": test_size, "train_counts": train, "test_counts": test}


def bootstrap_intervals(y_true, y_pred, y_score=None, *, seed=42, replicates=2000,
                        min_n=30, min_class=10, class_order=None) -> dict[str, Any]:
    """Paired row bootstrap. One input row must represent one sampling unit.

    Resample n rows with replacement within the panel. Apply coverage once,
    then use each metric's own denominator on every draw. Report 95% percentile
    bounds conditional on at least two valid draws for that metric. Compare
    all valid values before interpolation, using exact fractions for AP and
    binary64 for single ratios and signed square roots. No tolerance is used.
    """
    for name, value in (("replicates", replicates), ("seed", seed),
                        ("min_n", min_n), ("min_class", min_class)):
        if (isinstance(value, (bool, np.timedelta64))
                or not isinstance(value, (int, np.integer)) or value < 0):
            raise SupportPolicyError("INVALID_" + name.upper(), f"Invalid {name}")
    seed, replicates = int(seed), int(replicates)
    truth, pred, scores, score_reason = _panel(y_true, y_pred, y_score, class_order)
    base = _points(truth, pred, scores, score_reason)
    n = len(truth)
    covered = n > 0 and n >= min_n and min(base["counts"]["actual"].values()) >= min_class
    reasons = dict(base["metric_reasons"]) if covered else dict.fromkeys(
        METRICS, "INSUFFICIENT_CLASS_COVERAGE"
    )
    values = {key: [] for key in METRICS if key not in reasons}
    invalid = {key: Counter() for key in METRICS}
    rng = np.random.default_rng(seed)
    if values:
        for _ in range(replicates):
            idx = rng.integers(0, n, size=n)
            draw = _points(truth[idx], pred[idx], None if scores is None else scores[idx], score_reason)
            for key, valid in values.items():
                value = draw["metrics"][key]
                if value is None:
                    invalid[key][draw["metric_reasons"][key]] += 1
                else:
                    valid.append(value)

    intervals = dict.fromkeys(METRICS)
    meta = {}
    for key in METRICS:
        valid = values.get(key, [])
        attempted = replicates if key in values else 0
        meta[key] = {
            "attempted": attempted, "valid": len(valid), "invalid": sum(invalid[key].values()),
            "invalid_reasons": dict(invalid[key]),
            "valid_fraction": len(valid) / attempted if attempted else None,
            "degenerate": len(valid) >= 2 and min(valid) == max(valid),
        }
        if key in values:
            if len(valid) < 2:
                reasons[key] = "INSUFFICIENT_VALID_RESAMPLES"
            else:
                intervals[key] = np.percentile(np.asarray(valid, dtype=float), [2.5, 97.5]).tolist()
    return {
        "policy_version": POLICY_VERSION, "method": "paired_within_panel_default_rng_percentile",
        "sampling_unit": "row", "seed": seed, "n": n, "requested": replicates,
        "intervals": intervals, "interval_reasons": reasons, "interval_meta": meta,
    }


def strict_json(value: Any) -> str:
    """Reject nonfinite values even in nested results."""
    return json.dumps(value, allow_nan=False, sort_keys=True, separators=(",", ":"))
