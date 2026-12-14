"""Synthetic checks of the standalone P0-13-v1 contract."""

import json
import math
from fractions import Fraction
from itertools import product

import numpy as np
import pytest
from sklearn.metrics import average_precision_score, precision_recall_curve, roc_auc_score, roc_curve
from sklearn.model_selection import train_test_split

from services.evaluation import (
    SupportPolicyError,
    bootstrap_intervals,
    calculate_classification_metrics,
    check_split_feasibility,
    evaluate_binary,
    failed_binary_evaluation,
    strict_json,
)


def _finite(result):
    assert json.loads(strict_json(result)) == result


def test_all_small_confusion_matrices_from_margins():
    for tn, fp, fn, tp in product(range(4), repeat=4):
        truth = [0] * (tn + fp) + [1] * (fn + tp)
        pred = [0] * tn + [1] * fp + [0] * fn + [1] * tp
        result = evaluate_binary(truth, pred)
        _finite(result)
        assert result["policy_version"] == "P0-13-v1"
        assert result["confusion_matrix"] == [[tn, fp], [fn, tp]]
        n, positives, calls = len(truth), sum(truth), sum(pred)
        assert result["n"] == n
        assert result["counts"] == {
            "actual": {"0": n - positives, "1": positives},
            "predicted": {"0": n - calls, "1": calls},
        }
        expected = {}
        reasons = {}

        def ratio(key, numerator, denominator, reason):
            expected[key] = numerator / denominator if denominator else None
            if not denominator:
                reasons[key] = reason

        ratio("prevalence", positives, n, "NO_EVALUABLE_ROWS")
        ratio("accuracy", n - fp - fn, n, "NO_EVALUABLE_ROWS")
        ratio("specificity", tn, n - positives, "NO_ACTUAL_INACTIVE")
        ratio("recall", tp, positives, "NO_ACTUAL_ACTIVE")
        ratio("precision", tp, calls, "NO_PREDICTED_ACTIVE")
        ratio("f1", 2 * tp, 2 * tp + fp + fn, "NO_ACTUAL_OR_PREDICTED_ACTIVE")
        # BA as one rational expression and MCC as a binary Pearson correlation.
        variance = positives * (n - positives)
        ratio("balanced_accuracy", tp * (n - positives) + tn * positives,
              2 * variance, "ONE_CLASS_TRUTH")
        ratio("mcc", n * tp - positives * calls, math.sqrt(variance * calls * (n - calls)),
              "CONSTANT_PREDICTIONS" if variance else "ONE_CLASS_TRUTH")
        for key in ("roc_auc", "pr_auc"):
            expected[key] = None
            reasons[key] = "MISSING_PROBABILITIES"
        assert result["metrics"] == pytest.approx(expected, abs=1e-14)
        assert result["metric_reasons"] == reasons


@pytest.mark.parametrize("inactive,active,status,eligible", [
    (0, 0, "NO_EVALUABLE_ROWS", False),
    (1, 0, "ONE_CLASS_INACTIVE", False), (0, 1, "ONE_CLASS_ACTIVE", False),
    (30, 0, "ONE_CLASS_INACTIVE", False), (0, 30, "ONE_CLASS_ACTIVE", False),
    (29, 1, "SINGLETON_MINORITY", False), (1, 29, "SINGLETON_MINORITY", False),
    (18, 2, "COMPLETED", False), (21, 9, "COMPLETED", False),
    (19, 10, "COMPLETED", False), (20, 10, "COMPLETED", True),
])
def test_fixed_panel_support_is_independent_of_coverage(inactive, active, status, eligible):
    y = np.repeat([0, 1], [inactive, active])
    point = evaluate_binary(y, y, y, include_curves=True)
    _finite(point)
    assert point["status"] == status and point["eligible"] is eligible
    assert point["eligibility_reason"] == (None if eligible else "INSUFFICIENT_CLASS_COVERAGE")
    assert point["confusion_matrix"] == [[inactive, 0], [0, active]]
    if inactive and active:
        assert point["metrics"]["mcc"] == point["metrics"]["roc_auc"] == 1
        assert point["curve_reasons"] == {}
    else:
        assert point["roc_curve"] is point["pr_curve"] is None
        assert point["curve_reasons"] == dict.fromkeys(["roc_curve", "pr_curve"], "ONE_CLASS_TRUTH")
    if not eligible:
        ci = bootstrap_intervals(y, y, y, replicates=4)
        _finite(ci)
        assert set(ci["interval_reasons"].values()) == {"INSUFFICIENT_CLASS_COVERAGE"}
        assert all(v is None for v in ci["intervals"].values())
        assert all(m["attempted"] == 0 for m in ci["interval_meta"].values())


def test_stock_comparison_and_numeric_controls_preserve_legacy_interface():
    y, pred = [1, 0], [0, 0]
    assert calculate_classification_metrics(y, pred) == {
        "accuracy": .5, "balanced_accuracy": .5, "precision": 0, "recall": 0,
        "f1": 0, "mcc": 0, "specificity": 1,
    }
    stock = evaluate_binary(y, pred, [[.5, .5]] * 2, class_order=np.array([0, 1]))
    assert stock["metric_reasons"] == {"mcc": "CONSTANT_PREDICTIONS",
                                      "precision": "NO_PREDICTED_ACTIVE"}
    assert stock["metrics"]["mcc"] is stock["metrics"]["precision"] is None
    assert stock["metrics"]["recall"] == stock["metrics"]["f1"] == 0
    assert stock["metrics"]["pr_auc"] == stock["metrics"]["roc_auc"] == .5
    y = [0, 0, 1, 1]
    independent = evaluate_binary(y, [0, 1, 0, 1], [.1, .9, .1, .9])
    inverse = evaluate_binary(y, [1, 1, 0, 0], [.9, .9, .1, .1], include_curves=True)
    assert independent["metrics"]["mcc"] == 0
    assert inverse["metrics"]["mcc"] == -1
    assert inverse["metrics"]["roc_auc"] == inverse["metrics"]["specificity"] == 0
    assert inverse["roc_curve"]["tpr"] == [0, 0, 1]
    assert independent["metric_reasons"] == inverse["metric_reasons"] == {}


def test_failed_fit_is_separate_from_missing_scores_and_empty_data():
    failed = failed_binary_evaluation()
    _finite(failed)
    assert failed["status"] == failed["eligibility_reason"] == "TRAINING_FAILED"
    assert failed["n"] == 0 and not failed["eligible"]
    assert all(v is None for v in failed["metrics"].values())
    assert failed["metric_reasons"] == dict.fromkeys(failed["metrics"], "TRAINING_FAILED")
    assert evaluate_binary([], [])["status"] == "NO_EVALUABLE_ROWS"
    assert evaluate_binary([0, 0, 1, 1], [1] * 4)["status"] == "COMPLETED"


@pytest.mark.parametrize("invalid", [
    None, "01", {0, 1}, {0: 1}, [0, None], [0, "1"], [0, True], np.array([False, True]),
    [0, np.nan], [0, np.inf], [0, .5], [0, -1], [0, 2], [0, 1j], [0, 10**1000],
    [[0], [1]], np.empty((0, 2)), np.ma.array([0, 1], mask=[False, True]),
])
def test_bad_labels_cannot_enter_point_split_or_bootstrap(invalid):
    for fn, args in [(check_split_feasibility, (invalid,)),
                     (evaluate_binary, (invalid, [0, 1])),
                     (evaluate_binary, ([0, 1], invalid)),
                     (bootstrap_intervals, (invalid, [0, 1]))]:
        with pytest.raises(SupportPolicyError) as error:
            fn(*args)
        assert error.value.code == "INVALID_LABELS"


@pytest.mark.parametrize("fn", [evaluate_binary, bootstrap_intervals])
def test_misalignment_does_not_drop_rows(fn):
    with pytest.raises(SupportPolicyError) as error:
        fn([0, 1], [1])
    assert error.value.code == "LENGTH_MISMATCH"


Y = np.repeat([0, 1], 15)
PROBS = np.column_stack((1 - Y, Y))
OVER = Fraction(2**54 + 1, 2**54)
UNDER = -Fraction(1, 10**400)


@pytest.mark.parametrize("scores,order,reason", [
    (None, None, "MISSING_PROBABILITIES"),
    (PROBS, None, "MISSING_CLASS_ORDER"),
    (PROBS[:, ::-1], [1, 0], "CLASS_ORDER_MISMATCH"),
    ([[np.nan, .5]] * 30, None, "MISSING_CLASS_ORDER"),
    ([[-.1, 1.1]] * 30, [1, 0], "CLASS_ORDER_MISMATCH"),
    ([[0, OVER]] * 30, None, "MISSING_CLASS_ORDER"),
    ([[UNDER, 1]] * 30, [1, 0], "CLASS_ORDER_MISMATCH"),
    (PROBS, [1, 1], "CLASS_ORDER_MISMATCH"),
    *[(PROBS, order, "INVALID_CLASS_ORDER") for order in (
        [[0], [1]], [{}, {}], "01", {0, 1}, [0], [0, True], np.array([False, True]),
        [0, np.nan], [0, 2], [0, 10**1000],
    )],
    *[(s, [0, 1], "INVALID_PROBABILITIES") for s in (
        [0] * 15 + [OVER] * 15, [UNDER] * 15 + [1] * 15,
        [[1, 0]] * 15 + [[0, OVER]] * 15, [[1, UNDER]] * 15 + [[0, 1]] * 15,
        [[OVER, 0]] * 15 + [[0, 1]] * 15, [[1, 0]] * 15 + [[UNDER, 1]] * 15,
        np.ones((30, 1)), np.ones((30, 3)), np.ones((29, 2)), np.zeros((30, 2, 1)),
        [[.2, .8], [.3]] * 15, [[.6, .6]] * 30, [[-.1, 1.1]] * 30, [[np.nan, .5]] * 30,
        [0] * 29, [10**1000] * 30, [np.inf] * 30, [np.nan] * 30, [-.1] * 30,
        [1.1] * 30, ["bad"] * 30, ["0.2"] * 30, [None] * 30, [0, True] * 15,
        np.ones(30, dtype=bool), np.zeros(30, dtype=complex), np.zeros(30, dtype="datetime64[ns]"),
        np.ma.array(Y, mask=Y),
    )],
])
def test_score_rejection_preserves_points_and_intervals(scores, order, reason):
    point = evaluate_binary(Y, Y, scores, class_order=order, include_curves=True)
    ci = bootstrap_intervals(Y, Y, scores, class_order=order, replicates=4)
    _finite(point)
    _finite(ci)
    assert point["status"] == "COMPLETED" and point["eligible"]
    assert point["metrics"] == evaluate_binary(Y, Y)["metrics"]
    assert point["metric_reasons"] == dict.fromkeys(["roc_auc", "pr_auc"], reason)
    assert point["roc_curve"] is point["pr_curve"] is None
    assert point["curve_reasons"] == dict.fromkeys(["roc_curve", "pr_curve"], reason)
    assert ci["interval_reasons"] == point["metric_reasons"]
    for key in ("roc_auc", "pr_auc"):
        assert ci["interval_meta"][key] == {
            "attempted": 0, "valid": 0, "invalid": 0, "invalid_reasons": {},
            "valid_fraction": None, "degenerate": False,
        }
        assert ci["intervals"][key] is None
    assert ci["intervals"]["accuracy"] == [1, 1]
    assert ci["interval_meta"]["accuracy"]["valid"] == 4


def test_valid_high_precision_scores_rank_and_tie_at_binary64_precision():
    near = Fraction(2**54 - 1, 2**54)
    y = [0, 1]
    tied = evaluate_binary(y, y, [near, 1], include_curves=True)
    _finite(tied)
    assert tied == evaluate_binary(y, y, [[1 - near, near], [0, 1]],
                                   class_order=y, include_curves=True)
    assert tied["metrics"]["roc_auc"] == tied["metrics"]["pr_auc"] == .5
    assert tied["roc_curve"]["thresholds"] == [None, 1.]
    assert tied["pr_curve"]["thresholds"] == [1.]
    distinct = evaluate_binary(y, y, [math.nextafter(1., 0.), 1.])
    assert distinct["metrics"]["roc_auc"] == distinct["metrics"]["pr_auc"] == 1.
    assert bootstrap_intervals(Y, Y, [near] * 15 + [1] * 15, replicates=4) == (
        bootstrap_intervals(Y, Y, np.ones(30), replicates=4)
    )


def test_bad_scores_are_detected_even_with_one_truth_class():
    point = evaluate_binary([1], [1], [np.nan])
    assert point["metric_reasons"]["roc_auc"] == "INVALID_PROBABILITIES"
    assert point["metric_reasons"]["mcc"] == "ONE_CLASS_TRUTH"
    assert point["metrics"]["recall"] == 1


def test_invalid_split_controls():
    for size in (0, 1, np.nan, np.inf):
        with pytest.raises(ValueError):
            check_split_feasibility(Y, test_size=size)
    assert check_split_feasibility(Y, random_state=-1)["reason"] == "PARTITION_ERROR"


def test_tied_score_blocks_and_thresholds_in_both_input_forms():
    y = [0, 1, 0, 1, 1]
    scores = np.array([.1, .5, .5, .9, .5])
    point = evaluate_binary(y, [1] * 5, scores, include_curves=True)
    _finite(point)
    assert evaluate_binary(y, [1] * 5, np.column_stack((1 - scores, scores)),
                           class_order=[0, 1], include_curves=True) == point
    assert point["metric_reasons"] == {"mcc": "CONSTANT_PREDICTIONS"}
    # Four strict wins and two half-credit ties across six positive-negative pairs.
    assert point["metrics"]["roc_auc"] == pytest.approx(5 / 6)
    assert point["metrics"]["pr_auc"] == pytest.approx((1 + 2 * 3/4) / 3)
    assert point["roc_curve"] == {
        "thresholds": [None, .9, .5, .1], "origin_threshold_reason": "ABOVE_MAXIMUM_SCORE",
        "tpr": [0, 1/3, 1, 1], "fpr": [0, 0, .5, 1],
    }
    assert point["pr_curve"] == {"thresholds": [.1, .5, .9],
                                 "recall": [1, 1, 1/3, 0], "precision": [.6, .75, 1, 1]}
    tied = evaluate_binary(y, y, [.4] * 5)
    assert tied["metrics"]["pr_auc"] == .6 and tied["metrics"]["roc_auc"] == .5


def test_threshold_arrays_and_areas_against_sklearn():
    rng = np.random.default_rng(13)
    for bins in (1, 2, 7, 1000):
        for _ in range(8):
            y = rng.permutation(Y)
            scores = rng.integers(bins, size=len(y)) / bins
            point = evaluate_binary(y, y, scores, include_curves=True)
            _finite(point)
            roc, pr = point["roc_curve"], point["pr_curve"]
            fpr, tpr, thresholds = roc_curve(y, scores, drop_intermediate=False)
            assert roc["thresholds"] == [None, *thresholds[1:]]
            assert roc["fpr"] == fpr.tolist() and roc["tpr"] == tpr.tolist()
            precision, recall, thresholds = precision_recall_curve(y, scores)
            assert pr == {"precision": precision.tolist(), "recall": recall.tolist(),
                          "thresholds": thresholds.tolist()}
            assert point["metrics"]["roc_auc"] == pytest.approx(roc_auc_score(y, scores), abs=1e-14)
            assert point["metrics"]["pr_auc"] == pytest.approx(average_precision_score(y, scores), abs=1e-14)


def test_perfect_ranks_do_not_gain_roundoff_variation_in_average_precision():
    ci = bootstrap_intervals(Y, Y, np.arange(30) / 30, seed=42, replicates=32)
    assert ci["intervals"]["pr_auc"] == [1.0, 1.0]
    assert ci["interval_meta"]["pr_auc"]["degenerate"] is True


@pytest.mark.parametrize("metric,y,pred,scores,seed,expected", [
    # [[1,1],[4,2]] and [[5,1],[2,0]] have the same mean class recall.
    ("balanced_accuracy", [0]*4 + [1]*4, [0, 0, 1, 1]*2, None, 1117, 5/12),
    # Positive ranks give (1 + 1 + 2*4/6)/4 and (1 + 2*3/4)/3.
    ("pr_auc", [0]*4 + [1]*4, [0]*4 + [1]*4, [.1, .3, .6, .8, .2, .4, .7, .9], 22, 5/6),
    # [[0,1],[6,3]] and [[0,2],[4,4]] have negative MCC with square 1/6.
    ("mcc", [0]*2 + [1]*8, [1]*2 + [0]*5 + [1]*3, None, 173, -math.sqrt(1/6)),
])
def test_equivalent_draws_have_one_value(metric, y, pred, scores, seed, expected):
    ci = bootstrap_intervals(y, pred, scores, seed=seed, replicates=2, min_n=2, min_class=1)
    _finite(ci)
    assert ci["interval_meta"][metric] == {
        "attempted": 2, "valid": 2, "invalid": 0, "invalid_reasons": {},
        "valid_fraction": 1., "degenerate": True,
    }
    assert ci["intervals"][metric] == [expected, expected]
    assert metric not in ci["interval_reasons"]


def test_genuinely_varying_draws_for_every_metric():
    ci = bootstrap_intervals([0]*4 + [1]*4, [0, 0, 1, 1]*2, [.1, .3, .6, .8, .2, .4, .7, .9],
                             seed=1, replicates=2, min_n=2, min_class=1)
    _finite(ci)
    assert ci["interval_reasons"] == {}
    for key, meta in ci["interval_meta"].items():
        assert meta["valid"] == meta["attempted"] == 2
        assert meta["invalid"] == 0 and meta["invalid_reasons"] == {}
        assert meta["degenerate"] is False
        low, high = ci["intervals"][key]
        assert low < high


@pytest.mark.parametrize("base", [316, 347])
def test_distinct_average_precisions_survive_near_and_exact_float_ties(monkeypatch, base):
    # At positive rank i * (base + k), precision is 1 / (base + k).
    # Even and odd binomial weights give two very close but unequal means.
    ranks = []
    means = []
    for parity in (0, 1):
        offsets = [k for k in range(parity, 8, 2) for _ in range(math.comb(7, k))]
        ranks.append(np.arange(1, 65) * (base + np.array(offsets)))
        means.append(sum(Fraction(1, base + k) for k in offsets) / 64)
    assert means[0] > means[1]
    low, high = float(means[1]), float(means[0])
    assert high == (low if base == 347 else math.nextafter(low, 1.))

    # Both samples come from one descending panel. Replace each unwanted
    # positive with another copy of a neighboring negative.
    n = 64 * (base + 7)
    truth = np.zeros(n, dtype=int)
    truth[np.concatenate(ranks) - 1] = 1
    draws = []
    for omit, keep in zip(ranks, reversed(ranks)):
        indices = np.arange(n)
        indices[omit - 1] += np.where(truth[omit - 2], 1, -1)
        assert np.array_equal(np.flatnonzero(truth[indices]) + 1, keep)
        draws.append(indices)

    class FixedDraws:
        def integers(self, low, high, *, size):
            assert (low, high, size) == (0, n, n)
            return draws.pop(0)

    monkeypatch.setattr(np.random, "default_rng", lambda seed: FixedDraws())
    ci = bootstrap_intervals(truth, truth, np.arange(n, 0, -1) / n, replicates=2)
    _finite(ci)
    assert ci["interval_meta"]["pr_auc"]["valid"] == 2
    assert ci["interval_meta"]["pr_auc"]["degenerate"] is False
    assert ci["intervals"]["pr_auc"] == [low, high]


@pytest.mark.parametrize("inactive,active,fraction", [(2, 6, .25), (18, 2, .2), (6, 2, .75), (20, 10, .2)])
def test_stratification_reports_realized_margins(inactive, active, fraction):
    y = np.repeat([0, 1], [inactive, active])
    for seed in (0, 1, 2, 3, 42, 1042):
        split = check_split_feasibility(y, test_size=fraction, random_state=seed)
        _finite(split)
        train, test = train_test_split(range(len(y)), test_size=fraction, random_state=seed, stratify=y)
        for key, indices in (("train_counts", train), ("test_counts", test)):
            assert split[key] == {str(v): list(y[indices]).count(v) for v in [0, 1]}
        reason = None
        if len(set(y[test])) < 2:
            reason = "ONE_CLASS_TEST"
        elif len(set(y[train])) < 2:
            reason = "ONE_CLASS_TRAINING"
        assert split["reason"] == reason
        assert split["status"] == ("INFEASIBLE_SPLIT" if reason else "FEASIBLE")
        if (inactive, active, seed) == (2, 6, 1):
            assert split["test_counts"] == {"0": 0, "1": 2}


@pytest.mark.parametrize("y,reason", [
    ([], "NO_EVALUABLE_ROWS"), ([1] * 30, "ONE_CLASS_TRAINING"),
    ([0] * 29 + [1], "SINGLETON_MINORITY"), ([0] + [1] * 29, "SINGLETON_MINORITY"),
    ([0, 1] * 2, "PARTITION_TOO_SMALL"),
])
def test_impossible_split(y, reason):
    result = check_split_feasibility(y)
    assert result["status"] == "INFEASIBLE_SPLIT" and result["reason"] == reason


def test_paired_bootstrap_counts_and_conditional_bounds():
    pred = np.ones(30, dtype=int)
    pred[0] = 0
    ci = bootstrap_intervals(Y, pred, PROBS, class_order=[0, 1], seed=42, replicates=32)
    assert ci == bootstrap_intervals(Y, pred, Y, seed=42, replicates=32)
    _finite(ci)
    assert (ci["sampling_unit"], ci["seed"], ci["requested"], ci["n"]) == ("row", 42, 32, 30)
    rng = np.random.default_rng(42)
    valid = []
    for draw in rng.choice(30, size=(32, 30), replace=True):
        if len(set(pred[draw])) == 2:
            valid.append(np.corrcoef(Y[draw], pred[draw])[0, 1])
    assert len(valid) == 19
    assert ci["intervals"]["mcc"] == pytest.approx(np.quantile(valid, [.025, .975]))
    assert ci["interval_meta"]["mcc"] == {
        "attempted": 32, "valid": 19, "invalid": 13, "valid_fraction": 19/32,
        "invalid_reasons": {"CONSTANT_PREDICTIONS": 13}, "degenerate": False,
    }
    for key, meta in ci["interval_meta"].items():
        assert meta["valid"] + meta["invalid"] == meta["attempted"] == 32
        assert sum(meta["invalid_reasons"].values()) == meta["invalid"]
        if key != "mcc":
            assert meta["valid"] == 32
    for key in ("roc_auc", "pr_auc"):
        assert ci["intervals"][key] == [1, 1]
        assert ci["interval_meta"][key]["degenerate"] is True


@pytest.mark.parametrize("seed,draws,valid", [(42, 0, 0), (4, 2, 0), (0, 2, 1)])
def test_fewer_than_two_valid_draws(seed, draws, valid):
    ci = bootstrap_intervals([0, 1], [0, 1], [0, 1], min_n=2, min_class=1,
                             seed=seed, replicates=draws)
    _finite(ci)
    for key in ("mcc", "balanced_accuracy", "roc_auc", "pr_auc"):
        meta = ci["interval_meta"][key]
        assert meta["valid"] == valid and meta["invalid"] == draws - valid
        assert meta["invalid_reasons"] == ({"ONE_CLASS_TRUTH": draws - valid} if draws else {})
        assert meta["degenerate"] is False
        assert ci["intervals"][key] is None
        assert ci["interval_reasons"][key] == "INSUFFICIENT_VALID_RESAMPLES"


def test_skipped_mcc_and_coincident_valid_zero_draws():
    ci = bootstrap_intervals(Y, np.zeros_like(Y), replicates=32)
    assert ci["interval_meta"]["mcc"]["attempted"] == 0
    assert ci["interval_reasons"]["mcc"] == "CONSTANT_PREDICTIONS"
    assert ci["interval_reasons"]["precision"] == "NO_PREDICTED_ACTIVE"
    assert ci["intervals"]["recall"] == [0, 0]
    assert ci["interval_meta"]["recall"]["degenerate"] is True


@pytest.mark.parametrize("bad", [True, -1, 1.5, np.nan])
def test_replicate_validation(bad):
    with pytest.raises(SupportPolicyError) as error:
        bootstrap_intervals(Y, Y, replicates=bad)
    assert error.value.code == "INVALID_REPLICATES"


@pytest.mark.parametrize("value", [np.nan, np.inf, -np.inf])
def test_strict_serialization(value):
    with pytest.raises(ValueError):
        strict_json({"nested": [value]})
