"""Offline synthetic checks. No experiment directory is used for input or output."""
import csv
import json
import math
import sys
from argparse import Namespace
from fractions import Fraction

import numpy as np
import pandas as pd
import pytest

from experiments import run_benchmark as bench
from experiments import run_oecd_validation as oecd
from experiments import run_repeated_benchmark as repeated
from experiments import run_sensitivity_analysis as sensitivity
from experiments import run_target_holdout as holdout
from experiments import run_validation_diagnostics as diag
from experiments import run_y_randomization as randomize
from services.evaluation import METRICS, SupportPolicyError


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"), parse_constant=pytest.fail)


def read_csv(path):
    with path.open(encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream))


class Classifier:
    def __init__(self, predictions, scores, order=(0, 1)):
        self.predictions, self.scores, self.classes_ = predictions, scores, order
        self.calls = [0, 0]

    def predict(self, X):
        self.calls[0] += 1
        return self.predictions

    def predict_proba(self, X):
        self.calls[1] += 1
        if isinstance(self.scores, Exception):
            raise self.scores
        return self.scores


def evaluate(truth, predictions, scores=None, order=(0, 1)):
    result = bench.evaluate_model(Classifier(predictions, scores, order),
                                  pd.DataFrame(index=range(len(truth))), pd.Series(truth))
    json.dumps(result, allow_nan=False)
    for key in METRICS:
        assert (result[key] is None) == (key in result["metric_reasons"])
    return result


@pytest.mark.parametrize("scores,order,reason", [
    (None, [0, 1], "MISSING_PROBABILITIES"),
    ([[1, 0], [0, 1]], None, "MISSING_CLASS_ORDER"),
    ([[1, 0], [0, 1]], [1, 0], "CLASS_ORDER_MISMATCH"),
    ([[1, 0], [0, 1]], [[0], [1]], "INVALID_CLASS_ORDER"),
    *[(scores, [0, 1], "INVALID_PROBABILITIES") for scores in (
        [[.6, .6]] * 2, [[1], [0]], [[0], [1, 0]], [[0, 1]], [0, 1],
        [[float("nan"), 0], [0, 1]], [[float("inf"), 0], [0, 1]], [[True, 0], [0, 1]],
        [[10**1000, 0], [0, 1]], [[Fraction(2**54 + 1, 2**54), 0], [0, 1]],
        RuntimeError("optional prediction failed"),
    )],
])
def test_invalid_optional_output_keeps_labels_and_reasons(scores, order, reason):
    result = evaluate([0, 1], [0, 0], scores, order)
    assert result["confusion_matrix"] == [[1, 0], [1, 0]]
    assert result["accuracy"] == result["balanced_accuracy"] == .5
    assert result["recall"] == result["f1"] == 0
    assert result["metric_reasons"] == {
        "mcc": "CONSTANT_PREDICTIONS", "precision": "NO_PREDICTED_ACTIVE",
        "roc_auc": reason, "pr_auc": reason,
    }
    assert result["curve_reasons"] == {"pr_curve": reason, "roc_curve": reason}
    assert result["pr_curve"] is result["roc_curve"] is None
    report = result["classification_report"]
    assert report["Active"]["precision"] is report["weighted avg"]["precision"] is None
    assert report["Active"]["f1-score"] == 0 and report["Inactive"]["precision"] == .5
    assert result["classification_report_reasons"]["Active.precision"] == "NO_PREDICTED_ACTIVE"


def test_measured_zeros_reversal_ties_and_invalid_labels():
    reverse = evaluate([0, 1], [1, 0], [[0, 1], [1, 0]])
    assert reverse["roc_auc"] == reverse["specificity"] == 0 and reverse["mcc"] == -1
    assert reverse["roc_curve"]["thresholds"] == [None, 1, 0]
    assert reverse["roc_curve"]["origin_threshold_reason"] == "ABOVE_MAXIMUM_SCORE"
    assert reverse["pr_curve"]["thresholds"] == [0, 1]
    tied = evaluate([0, 0, 1, 1], [0, 1, 0, 1], [[.5, .5]] * 4)
    assert tied["mcc"] == 0 and tied["metric_reasons"] == {}
    assert tied["roc_auc"] == tied["pr_auc"] == .5
    with pytest.raises(SupportPolicyError):
        evaluate([0, 1], [0, 2])


@pytest.mark.parametrize("truth,status", [
    ([], "NO_EVALUABLE_ROWS"), ([0], "ONE_CLASS_INACTIVE"), ([1] * 30, "ONE_CLASS_ACTIVE"),
    ([0] * 29 + [1], "SINGLETON_MINORITY"), ([1] * 29 + [0], "SINGLETON_MINORITY"),
])
def test_external_panel_coverage_and_empty_strata(truth, status):
    scores = [[1 - y, y] for y in truth]
    model = Classifier(truth, scores)
    panel = oecd.external_panel(model, truth, truth, [.5] * len(truth), seed=123)
    json.dumps(panel, allow_nan=False)
    assert model.calls == ([1, 1] if truth else [0, 0])
    assert panel["status"] == "INSUFFICIENT_CLASS_COVERAGE"
    result = panel["metrics"]
    assert result["status"] == status
    assert result["confusion_matrix"] == [[truth.count(0), 0], [0, truth.count(1)]]
    assert result["accuracy"] == (1 if truth else None)
    assert result["mcc"] == (1 if len(set(truth)) == 2 else None)
    assert result["specificity"] == (1 if 0 in truth else None)
    assert result["recall"] == (1 if 1 in truth else None)
    support = result["bootstrap_support"]
    assert support["seed"] == 123 and support["requested"] == 2000
    assert set(support["interval_reasons"].values()) == {"INSUFFICIENT_CLASS_COVERAGE"}
    assert all(row["attempted"] == 0 for row in support["interval_meta"].values())
    assert all(bounds is None for bounds in result["bootstrap_confidence_intervals"].values())
    groups = panel["applicability_domain"]["performance_by_status"]
    assert len(groups) == 3 and sum(x["n"] for x in groups.values()) == len(truth)
    assert groups["OUT_OF_DOMAIN"]["metrics"]["status"] == "NO_EVALUABLE_ROWS"
    assert groups["BORDERLINE"]["median_max_similarity"] is None


@pytest.mark.parametrize("order", [[0, 1], [1, 0], None])
def test_paired_bootstrap_wrappers_and_conditional_denominators(order):
    truth = np.array([0, 1] * 15)
    predicted = np.array([0] + [1] * 29)
    scores = np.column_stack([1 - truth, truth])
    ci = oecd.bootstrap_confidence_intervals(truth, predicted, scores, seed=42, replicates=32, class_order=order)
    assert ci == diag.bootstrap_metric_intervals(truth, predicted, scores, seed=42, iterations=32, class_order=order)
    assert ci["sampling_unit"] == "row" and ci["n"] == 30
    for key, meta in ci["interval_meta"].items():
        assert meta["valid"] + meta["invalid"] == meta["attempted"]
        assert sum(meta["invalid_reasons"].values()) == meta["invalid"]
        assert (ci["intervals"][key] is None) == (key in ci["interval_reasons"])
    draws = np.random.default_rng(42).choice(30, size=(32, 30))
    valid = [np.corrcoef(truth[idx], predicted[idx])[0, 1] for idx in draws if 0 in idx]
    assert len(valid) == ci["interval_meta"]["mcc"]["valid"] == 19
    assert ci["interval_meta"]["mcc"]["invalid_reasons"] == {"CONSTANT_PREDICTIONS": 13}
    assert ci["intervals"]["mcc"] == pytest.approx(np.quantile(valid, [.025, .975]))
    if order == [0, 1]:
        assert ci["intervals"]["pr_auc"] == [1, 1]
        assert ci["interval_meta"]["roc_auc"]["degenerate"]
    else:
        assert ci["interval_meta"]["pr_auc"]["attempted"] == 0
        assert ci["interval_reasons"]["roc_auc"] == ("CLASS_ORDER_MISMATCH" if order else "MISSING_CLASS_ORDER")


def test_oecd_invalid_matrix_reaches_bootstrap_and_strata():
    truth = [0, 1] * 15
    model = Classifier([0] * 30, [[.6, .6]] + [[0, 1]] * 29)
    panel = oecd.external_panel(model, truth, truth, [.1, .3, .5] * 10, seed=17)
    assert model.calls == [1, 1]
    assert panel["status"] == "COMPLETED_WITH_UNAVAILABLE_METRICS" and panel["metrics"]["eligible"]
    support = panel["metrics"]["bootstrap_support"]
    assert support["interval_meta"]["accuracy"]["valid"] == 2000
    assert support["interval_meta"]["roc_auc"]["attempted"] == 0
    assert support["interval_reasons"]["roc_auc"] == "INVALID_PROBABILITIES"
    for group in panel["applicability_domain"]["performance_by_status"].values():
        r = group["metrics"]
        assert r["n"] == 10 and r["accuracy"] == .5
        assert r["metric_reasons"]["pr_auc"] == "INVALID_PROBABILITIES"
    json.dumps(panel, allow_nan=False)


def test_diagnostic_losses_have_their_own_support():
    r = diag.classification_metrics([0], [0], [[.75, .25]], class_order=[0, 1])
    assert r["brier_score"] == .0625 and r["log_loss"] == pytest.approx(-math.log(.75))
    assert r["metric_reasons"]["roc_auc"] == "ONE_CLASS_TRUTH"
    r = diag.classification_metrics([1, 0], [1, 0], [[0, 1], [1, 0]], class_order=[1, 0])
    assert r["mcc"] == 1 and r["brier_score"] is r["log_loss"] is None
    assert r["metric_reasons"]["log_loss"] == "CLASS_ORDER_MISMATCH"


@pytest.fixture
def args(tmp_path):
    path = tmp_path / "input.csv"
    path.write_text("smiles,bioactivity_class,target_name\n" + "".join(
        f"{'C' * i},{label},{target}\n"
        for target, label in [("A", "Active"), ("B", "Inactive")] for i in range(1, 7)
    ), encoding="utf-8")
    return Namespace(input=str(path), output=str(tmp_path / "out"), seed=42, seeds="13,42,77",
                     test_size=.5, fingerprint_type="Morgan", fingerprint_bits=64, fingerprint_radius=2,
                     descriptors="MolWt,TPSA", models="LogisticRegression", model="LogisticRegression",
                     one_hot_column="target_name", imputer_strategy="mean", resampling=False,
                     split_strategy="random", activity_threshold_nm=None, calibration_bins=4,
                     save_models=False, n_estimators=2)


def test_synthetic_repeated_runner_majority_and_finite_files(args, tmp_path):
    summary = repeated.main(args)
    majority = summary["baselines"]["majority_class"]
    assert majority["mcc"]["values"] == [None] * 3
    assert majority["mcc"]["invalid_reasons"] == {"CONSTANT_PREDICTIONS": 3}
    assert majority["mcc"]["mean"] is majority["mcc"]["sample_std"] is None
    assert majority["no_skill_pr_auc"]["values"] == [.5] * 3
    assert majority["balanced_accuracy"]["sample_std"] == 0
    assert read_json(tmp_path / "out/repeated_summary.json") == summary
    for seed in summary["seeds"]:
        result = read_json(tmp_path / f"out/seed-{seed}/results.json")[args.model]
        assert result["roc_curve"]["thresholds"][0] is None
        assert summary["runs"][str(seed)]["support"][args.model]["n"] == 6


def synthetic_result(seed):
    return bench.point_metrics([0, 0, 1, 1], {13: [0] * 4, 42: [1, 1, 0, 0], 77: [0, 1, 0, 1]}[seed])


def test_randomized_partial_zero_negative_and_missing(args, tmp_path, monkeypatch):
    monkeypatch.setattr(randomize, "run_single", lambda path, out, seed, n: {"results": synthetic_result(seed)})
    summary = randomize.main(args)
    assert read_json(tmp_path / "out/summary.json") == summary
    mcc = summary["aggregate"]["mcc"]
    assert mcc["values"] == [None, -1, 0] and mcc["reasons"] == ["CONSTANT_PREDICTIONS", None, None]
    assert mcc["mean"] == -.5 and mcc["sample_std"] == pytest.approx(math.sqrt(.5))
    assert (mcc["coverage"], mcc["valid"], mcc["invalid"], mcc["attempted"]) == ("PARTIAL", 2, 1, 3)
    roc = summary["aggregate"]["roc_auc"]
    assert roc["coverage"] == "NONE" and roc["mean_reason"] == "NO_VALID_SEEDS"
    assert roc["mean"] is roc["sample_std"] is None
    rows = read_csv(tmp_path / "out/summary.csv")
    assert [r["mcc"] for r in rows] == ["", "-1.0", "0.0"]
    assert rows[0]["mcc_reason"] == "CONSTANT_PREDICTIONS" and rows[2]["mcc_reason"] == ""
    assert rows[1]["tn"] == "0" and rows[1]["fp"] == "2"
    one = bench.seed_summary([synthetic_result(13), synthetic_result(77)], "mcc")
    assert one["sample_std"] is None and one["sample_std_reason"] == "INSUFFICIENT_VALID_SEEDS"
    assert one["mean"] == 0


@pytest.mark.parametrize("runner", [randomize.main, repeated.main])
def test_duplicate_seeds_do_not_count_twice(runner, args):
    args.seeds = "13,13"
    with pytest.raises(ValueError, match="unique"):
        runner(args)


class ConstantModel:
    classes_ = [0, 1]

    def fit(self, X, y):
        return self

    def set_params(self, **kwargs):
        return self

    def predict(self, X):
        return np.zeros(len(X), dtype=int)

    def predict_proba(self, X):
        return [[.6, .6]] * len(X)


def test_strict_model_parameters_and_results(args, tmp_path, monkeypatch):
    class WithParameters(ConstantModel):
        def get_params(self, deep=False):
            return {"missing": float("nan"), "weight": self.weight}

    model = WithParameters()
    model.weight = float("inf")
    monkeypatch.setattr(bench, "get_models", lambda: {args.model: model})
    with pytest.raises(ValueError, match="Out of range"):
        bench.run_benchmark(args)
    assert not list((tmp_path / "out").glob("*.json"))
    model.weight = 1
    bench.run_benchmark(args)
    result = read_json(tmp_path / "out/results.json")[args.model]
    assert result["parameters"]["missing"] == {"sentinel": "NaN"}
    assert result["roc_auc"] is None and result["recall"] == 0


def test_partial_repeated_support_and_varying_majority(args, monkeypatch):
    def stub(run):
        called = int(run.seed == 42)
        majority = bench.point_metrics([0, 1], [called, called])
        majority.update({"class": called, "train_active_fraction": .4 + called * .2,
                         "test_active_fraction": .5, "no_skill_pr_auc": .5})
        return {"manifest": {"baselines": {"majority_class": majority},
                             "configuration": {"activity_threshold_nm": 10000}},
                "results": {args.model: synthetic_result(run.seed)}}

    monkeypatch.setattr(repeated, "run_benchmark", stub)
    result = repeated.main(args)
    aggregate = result["aggregate"][args.model]
    assert aggregate["mcc"]["coverage"] == "PARTIAL" and aggregate["mcc"]["mean"] == -.5
    assert aggregate["precision"]["values"] == [None, 0, .5]
    assert aggregate["precision"]["mean"] == .25
    baseline = result["baselines"]["majority_class"]
    assert baseline["class"] is None and baseline["classes"] == [0, 1, 0]
    assert baseline["precision"]["valid"] == 1 and baseline["precision"]["sample_std"] is None
    assert baseline["mcc"]["mean_reason"] == "NO_VALID_SEEDS"
    assert result["runs"]["13"]["support"][args.model]["mcc_reason"] == "CONSTANT_PREDICTIONS"


def test_randomization_single_scaffold_run_preserves_optional_failure(tmp_path, monkeypatch):
    path = tmp_path / "rings.csv"
    path.write_text("smiles,bioactivity_class,target_name\n" + "".join(
        f"{ring},{label},{target}\n"
        for ring in ["C1CC1", "C1CCC1", "C1CCCC1", "C1CCCCC1", "c1ccccc1"]
        for target, label in [("T1", "Active"), ("T2", "Inactive")]
    ))
    monkeypatch.setattr(randomize, "get_models", lambda: {"RandomForestClassifier": ConstantModel()})
    run = randomize.run_single(path, tmp_path, 13, 2)
    assert run["results"]["n"] == run["split_metadata"]["test_rows"] == 2
    assert run["results"]["metric_reasons"]["roc_auc"] == "INVALID_PROBABILITIES"
    assert run["results"]["accuracy"] is not None
    json.dumps(run, allow_nan=False)


def test_target_holdout_and_sensitivity_csv(args, tmp_path, monkeypatch):
    monkeypatch.setattr(holdout, "get_models", lambda: {"RandomForestClassifier": ConstantModel()})
    path = tmp_path / "input.csv"
    output = tmp_path / "out"
    holdout.run_target_holdout(path, output, 42, 2)
    rows = read_csv(output / "target_holdout_summary.csv")
    assert [row["accuracy"] for row in rows] == ["0.0", "1.0"]
    assert all(row["mcc"] == "" and row["mcc_reason"] == "ONE_CLASS_TRUTH" for row in rows)
    assert rows[0]["roc_auc_reason"] == "INVALID_PROBABILITIES"
    assert read_json(output / "manifest.json")["results"][0]["mcc"] is None

    def stub(variant):
        return {"results": {"RandomForestClassifier": synthetic_result(13)},
                "manifest": {"feature_metadata": {"feature_count": 1, "row_count": 8},
                             "split_metadata": {"test_rows": 4}}}
    monkeypatch.setattr(sensitivity, "run_benchmark", stub)
    sensitivity.run_sensitivity(path, tmp_path / "variants", 42)
    rows = read_csv(tmp_path / "variants/sensitivity_summary.csv")
    assert len(rows) == 7
    assert all(row["mcc_reason"] == "CONSTANT_PREDICTIONS" and row["mcc"] == "" for row in rows)
    assert all(row["f1"] == "0.0" and row["fn"] == "2" for row in rows)


@pytest.mark.parametrize("invalid", [True, False])
def test_diagnostics_serialization_and_calibration(args, tmp_path, monkeypatch, invalid):
    if invalid:
        monkeypatch.setattr(diag, "get_models", lambda: {args.model: ConstantModel()})
    manifest = diag.run_diagnostics(args)
    directory = tmp_path / "out"
    assert manifest == read_json(directory / "manifest.json")
    groups = read_json(directory / "applicability_domain_performance.json")
    assert len(groups) == 6 and sum(row["n"] for row in groups.values()) == 6
    assert any(row["status"] == "NO_EVALUABLE_ROWS" for row in groups.values())
    targets = read_json(directory / "per_target_metrics.json")
    assert [row["bootstrap_support"]["seed"] for row in targets.values()] == [42, 43]
    assert targets["A"]["active"] == targets["B"]["inactive"] == 3
    assert targets["A"]["bootstrap_95_ci"]["roc_auc"] is None
    calibration = read_json(directory / "calibration_bins.json")
    predictions = read_csv(directory / manifest["outputs"]["predictions"])
    if invalid:
        assert calibration == {"bins": [], "expected_calibration_error": None, "reason": "INVALID_PROBABILITIES"}
        assert all(row["probability_active"] == "" and row["probability_active_reason"] == "INVALID_PROBABILITIES"
                   for row in predictions)
        assert targets["A"]["accuracy"] == 0 and targets["B"]["accuracy"] == 1
        assert targets["B"]["metric_reasons"]["brier_score"] == "INVALID_PROBABILITIES"
    else:
        assert sum(row["count"] for row in calibration["bins"]) == len(predictions) == 6
        assert targets["A"]["brier_score"] is not None


def test_external_singleton_does_not_require_stratified_split(tmp_path, monkeypatch):
    path = tmp_path / "single.csv"
    path.write_text("target_name,smiles,bioactivity_class\nA,CCC,Active\n")
    monkeypatch.setattr(oecd, "TARGETS", ["A", "B"])

    class Identity:
        def transform(self, frame):
            return frame

    def fit(*args):
        return {"data_audit": {"activity_threshold_nm": 10000}}, ConstantModel(), Identity(), np.zeros((1, 256))

    monkeypatch.setattr(oecd, "fit_target_model", fit)
    monkeypatch.setattr(sys, "argv", ["oecd", "--input", str(path), "--external-input", str(path),
                                      "--output", str(tmp_path / "out")])
    oecd.main()
    payload = read_json(tmp_path / "out/target_model_evidence.json")
    assert payload["status"] == "EXTERNAL_VALIDATION_PARTIAL"
    assert payload["profiles"]["B"]["external_validation"]["status"] == "MISSING_TARGET_ROWS"
    ext = payload["profiles"]["A"]["external_validation"]
    assert ext["metrics"]["confusion_matrix"] == [[0, 0], [1, 0]]
    assert ext["metrics"]["metric_reasons"]["specificity"] == "NO_ACTUAL_INACTIVE"
    assert ext["metrics"]["bootstrap_support"]["interval_meta"]["mcc"]["attempted"] == 0
