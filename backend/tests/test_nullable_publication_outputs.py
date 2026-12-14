"""Offline checks of the repeated-benchmark to publication CLI handoff."""

from __future__ import annotations

import csv
import hashlib
import json
import subprocess
import sys
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from matplotlib.container import BarContainer
from matplotlib.figure import Figure

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from experiments import generate_publication_outputs as renderer  # noqa: E402
from experiments import run_benchmark as bench  # noqa: E402
from experiments import run_repeated_benchmark as repeated  # noqa: E402


LR, RF, GB, SVC, MLP = bench.DEFAULT_MODELS


def _load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def _current(root, monkeypatch):
    """Run E's parser, evaluators, seed writers and aggregation with controlled test calls."""
    path = root / "synthetic.csv"
    path.write_text("synthetic\n", encoding="utf-8")
    monkeypatch.setattr(sys, "argv", ["run_repeated_benchmark.py", "--input", str(path), "--output", str(root)])

    def features(frame, *, split_seed, **kwargs):
        active = 1500 if split_seed == 42 else 3000
        truth = np.repeat([0, 1], [6000 - active, active])
        panel = pd.DataFrame({"truth": truth, "seed": split_seed})
        return panel, pd.Series(truth), {"data_audit": {"activity_threshold_nm": 1000}}

    class Model:
        classes_ = [0, 1]

        def __init__(self, name):
            self.name = name

        def fit(self, x, y):
            pass

        def get_params(self, deep):
            return {}

        def predict(self, x):
            seed = x.seed.iloc[0]
            truth = x.truth.to_numpy()
            self.scores = np.full(len(x), np.nan)
            calls = np.zeros_like(truth)
            if self.name == SVC or (self.name == RF and seed != 77):
                calls = truth if self.name == SVC else 1 - truth
                self.scores = np.where(calls, 0.9, 0.1)
            elif self.name == LR and seed == 42:
                calls[::2] = 1
                self.scores.fill(0.5)
            elif self.name == GB and seed == 13:
                calls[2::2] = 1
            return calls

        def predict_proba(self, x):
            return np.column_stack((1 - self.scores, self.scores))

    monkeypatch.setattr(bench, "load_benchmark_input", lambda path: pd.DataFrame())
    monkeypatch.setattr(bench, "build_features", features)
    monkeypatch.setattr(bench, "prepare_split", lambda x, y, **kw: (None, x, pd.Series([0, 1, 0]), y, {}))
    monkeypatch.setattr(bench, "get_models", lambda: {name: Model(name) for name in bench.DEFAULT_MODELS})
    repeated.main(repeated.parse_args())
    return root / "repeated_summary.json", root / "seed-42/results.json"


@pytest.fixture
def current(tmp_path, monkeypatch):
    return _current(tmp_path, monkeypatch)


def _legacy(root):
    summary = {"split_strategy": "random", "aggregate": {}}
    results = {}
    for name, mean, sd in [(RF, -0.25, 0.01), (GB, 0.00033333, 0.0001), (LR, 0, 0)]:
        summary["aggregate"][name] = {
            m: {"mean": mean, "sample_std": sd} if m == "mcc" else {"mean": 0.5, "sample_std": 0.1}
            for m in renderer.METRICS
        }
        results[name] = {
            "roc_auc": 0.5, "pr_auc": 0.5,
            "roc_curve": {"fpr": [0, 1], "tpr": [0, 1], "thresholds": [float("inf"), 0.5]},
            "pr_curve": {"recall": [1, 0], "precision": [0.5, 1], "thresholds": [0.5]},
        }
    summary_path = root / "repeated_summary.json"
    seed_path = root / "seed-42/results.json"
    seed_path.parent.mkdir()
    summary_path.write_text(json.dumps(summary), encoding="utf-8")
    seed_path.write_text(json.dumps(results), encoding="utf-8")
    return summary_path, seed_path


def _args(summary, seed, out):
    return [renderer.__file__, "--repeated-summary", str(summary), "--seed-results", str(seed), "--output", str(out)]


@pytest.fixture
def figures(monkeypatch):
    saved = {}

    def capture(fig, path, **kwargs):
        saved[path.name.split("_")[0]] = fig

    monkeypatch.setattr(Figure, "savefig", capture)
    return saved


def _legend(ax):
    return [text.get_text() for text in ax.get_legend().get_texts()]


@pytest.mark.parametrize("legacy", [False, True], ids=["current", "legacy"])
def test_cli_round_trip(tmp_path, monkeypatch, legacy):
    summary, seed = _legacy(tmp_path) if legacy else _current(tmp_path, monkeypatch)
    before = {p: p.read_bytes() for p in tmp_path.rglob("*") if p.is_file()}
    out = tmp_path / "out"
    proc = subprocess.run([sys.executable, "-B", *_args(summary, seed, out)], check=True, capture_output=True, text=True)
    assert "No artists" not in proc.stderr and "constrained_layout" not in proc.stderr
    assert {p: p.read_bytes() for p in before} == before
    manifest = _load(out / "manifest.json")
    for key, path in [("repeated_summary", summary), ("seed_results", seed)]:
        assert manifest["inputs"][key]["sha256"] == hashlib.sha256(before[path]).hexdigest()
    config = manifest["configuration"]
    assert config["seed"] == "42"
    assert config["pr_auc_statistic"] == "average precision"
    assert config["model_order"] == config["seed_model_order"] == (bench.DEFAULT_MODELS[:3] if legacy else bench.DEFAULT_MODELS)
    assert config["no_skill_pr_auc"] == (None if legacy else 0.25)
    for plot in ("benchmark_metrics", "roc_curves", "pr_curves"):
        assert next(out.glob(f"{plot}_*.png")).read_bytes().startswith(b"\x89PNG")
    with (out / "benchmark_summary.csv").open(encoding="utf-8", newline="") as stream:
        records = {row["model"]: row for row in csv.DictReader(stream)}
    assert list(records) == config["model_order"]
    tex = (out / "benchmark_summary.tex").read_text(encoding="utf-8")
    assert "AP = average precision" in tex and "ROC-AUC & AP" in tex
    assert "PR-AUC" not in tex
    if legacy:
        assert records[LR]["mcc_legacy"] == "True"
        assert records[LR]["mcc_coverage"] == records[LR]["mcc_invalid_reasons"] == ""
        assert records[LR]["mcc_mean"] == records[LR]["mcc_std"] == "0.00000000"
        assert records[RF]["mcc_mean"] == "-0.25000000"
        assert records[GB]["mcc_mean"] == "0.00033333"
        assert r"0.000 $\pm$ 0.000" in tex and r"-0.250 $\pm$ 0.010" in tex
        assert "Seed support unavailable" in tex and "Seeds &" not in tex
        return
    assert config["seed_curve_reasons"][GB]["pr_curve"] == "INVALID_PROBABILITIES"
    source = _load(summary)
    assert source["baselines"]["majority_class"]["no_skill_pr_auc"]["values"] == [0.5, 0.25, 0.5]
    assert "baselines" not in _load(seed)
    for row in renderer.summary_rows(source):
        model = row["model"]
        record = records[model]
        for metric in renderer.METRICS:
            data = source["aggregate"][model][metric]
            assert row[f"{metric}_values"] == [source["runs"][str(s)]["support"][model][metric] for s in source["seeds"]]
            assert row[f"{metric}_reasons"] == data["reasons"]
            for key in ("coverage", "attempted", "valid", "invalid", "mean_reason", "sample_std_reason"):
                assert record[f"{metric}_{key}"] == ("" if data[key] is None else str(data[key]))
            assert json.loads(record[f"{metric}_invalid_reasons"]) == data["invalid_reasons"]
            for key, column in [("mean", "mean"), ("sample_std", "std")]:
                assert record[f"{metric}_{column}"] == ("" if data[key] is None else f"{data[key]:.8f}")
    assert records[LR]["mcc_valid"] == "1" and records[LR]["mcc_mean"] == "0.00000000"
    assert records[LR]["mcc_std"] == "" and records[LR]["mcc_sample_std_reason"] == "INSUFFICIENT_VALID_SEEDS"
    assert records[RF]["mcc_std"] == "0.00000000" and records[GB]["mcc_mean"] == "0.00033333"
    assert records[MLP]["mcc_mean"] == "" and records[MLP]["mcc_reason"] == "NO_VALID_SEEDS"
    assert r"Random forest & 0.000 $\pm$ 0.000 & -1.000 $\pm$ 0.000" in tex
    assert " & 0.000 & 0.500 & 0.250" in tex and " & 0.000 & — & —" in tex
    assert " & — & — & —" in tex
    assert "1/3b" in tex and "0/3c" in tex and "2/3b" in tex and "3/3" in tex
    assert "b = constant predictions" in tex and "c = invalid probabilities" in tex


def test_seed_artists_from_cli(current, figures, monkeypatch, tmp_path):
    monkeypatch.setattr(sys, "argv", _args(*current, tmp_path / "out"))
    renderer.main()
    roc, pr = [figures[k].axes[0] for k in ("roc", "pr")]
    assert _legend(roc) == ["Logistic regression (ROC AUC=0.500)", "Random forest (ROC AUC=0.000)", "SVC (ROC AUC=1.000)"]
    assert _legend(pr) == ["Logistic regression (AP=0.250)", "Random forest (AP=0.250)", "SVC (AP=1.000)",
                           "No-skill prevalence (0.250)"]
    assert len(roc.lines) == len(pr.lines) == 4
    assert list(pr.lines[-1].get_ydata()) == [0.25, 0.25]
    results = _load(current[1])
    for i, name in enumerate([LR, RF, SVC]):
        assert roc.lines[i].get_color() == pr.lines[i].get_color() == renderer.COLORS[bench.DEFAULT_MODELS.index(name)]
        assert list(roc.lines[i].get_xdata()) == results[name]["roc_curve"]["fpr"]
        assert list(pr.lines[i].get_ydata()) == results[name]["pr_curve"]["precision"]
    assert results[LR]["roc_curve"]["thresholds"][0] is None
    assert -np.trapezoid(pr.lines[1].get_ydata(), pr.lines[1].get_xdata()) == pytest.approx(0.125)


def test_absent_or_zero_seed_reference(current, figures, monkeypatch, tmp_path):
    summary, seed = current
    source = _load(summary)
    baseline = source["runs"]["42"]["manifest"]["baselines"]["majority_class"]
    assert source["baselines"]["majority_class"]["no_skill_pr_auc"]["mean"] == pytest.approx(5 / 12)
    variant = tmp_path / "variant.json"
    monkeypatch.setattr(sys, "argv", _args(variant, seed, tmp_path / "out"))
    for value in (0, None):
        if value is None:
            del baseline["no_skill_pr_auc"]
        else:
            baseline["no_skill_pr_auc"] = value
        variant.write_text(json.dumps(source), encoding="utf-8")
        renderer.main()
        lines = figures["pr"].axes[0].lines
        assert len(lines) == (3 if value is None else 4)
        if value == 0:
            assert list(lines[-1].get_ydata()) == [0, 0]
    assert renderer._seed_prevalence(source, "13") == 0.5
    assert renderer._seed_prevalence(source, "7") is None
    assert renderer._prevalence_reference(source) is None
    monkeypatch.setattr(sys, "argv", _args(summary, tmp_path / "seed-13/results.json", tmp_path / "other"))
    renderer.main()
    assert list(figures["pr"].axes[0].lines[-1].get_ydata()) == [0.5, 0.5]
    assert _load(tmp_path / "other/manifest.json")["configuration"]["seed"] == "13"
    source["runs"]["42"]["manifest"]["configuration"]["seed"] = 13
    with pytest.raises(ValueError, match="seed 42"):
        renderer._seed_prevalence(source, "42")


def test_legacy_thresholds_and_invalid_coordinates(tmp_path, figures):
    _, seed = _legacy(tmp_path)
    results = _load(seed)
    results["no_skill_pr_auc"] = 0
    results[LR]["roc_curve"]["fpr"] = [0, float("inf"), 1]
    results[LR]["roc_curve"]["tpr"] = [0, 0.5, 1]
    results[LR]["pr_curve"]["precision"][0] = float("nan")
    results[GB]["pr_curve"]["recall"] = [0]
    results[GB]["roc_auc"] = None
    results[RF]["pr_auc"] = 0.0
    renderer.plot_seed_curves(results, tmp_path, "42", "random")
    roc, pr = [figures[k].axes[0] for k in ("roc", "pr")]
    assert _legend(roc) == ["Random forest (ROC AUC=0.500)", "Gradient boosting"]
    assert _legend(pr) == ["Random forest (AP=0.000)", "No-skill prevalence (0.000)"]
    assert list(roc.lines[0].get_xdata()) == [0, 1]
    assert len(roc.lines) == 3 and len(pr.lines) == 2


def test_extra_seed_models_and_unavailable_slots(tmp_path, figures, monkeypatch):
    summary, seed = _legacy(tmp_path)
    original = _load(seed)
    # Deliberately different sets and input orders. RF is absent, GB has no PR curve.
    results = {"Zed": original[LR], MLP: original[RF], GB: {**original[GB], "pr_curve": None},
               "Alpha": original[LR], LR: original[LR], "baselines": {"majority_class": {}}}
    variant = seed.with_name("extra.json")
    variant.write_text(json.dumps(results), encoding="utf-8")
    monkeypatch.setattr(sys, "argv", _args(summary, variant, tmp_path / "out"))
    renderer.main()
    config = _load(tmp_path / "out/manifest.json")["configuration"]
    assert config["model_order"] == [LR, RF, GB]
    assert config["seed_model_order"] == [LR, GB, MLP, "Alpha", "Zed"]
    roc, pr = [figures[k].axes[0] for k in ("roc", "pr")]
    assert [label.split(" (")[0] for label in _legend(roc)] == [
        "Logistic regression", "Gradient boosting", "MLP", "Alpha", "Zed"
    ]
    assert [label.split(" (")[0] for label in _legend(pr)] == ["Logistic regression", "MLP", "Alpha", "Zed"]
    assert [line.get_color() for line in pr.lines] == [roc.lines[i].get_color() for i in (0, 2, 3, 4)]
    assert roc.lines[1].get_color() == renderer.COLORS[2]


def test_bars_whiskers_and_support_key(current, tmp_path, figures):
    rows = renderer.summary_rows(_load(current[0]))
    renderer.plot_metric_summary(rows, tmp_path, "scaffold")
    ax, key, notes = figures["benchmark"].axes
    assert _legend(ax) == [row["model_label"] for row in rows]
    assert len({patch.get_facecolor() for patch in ax.patches}) == 5
    assert ax.get_ylim()[0] < -1 and ax.get_ylim()[1] > 1
    assert [t.get_text() for t in ax.get_xticklabels()][-2:] == ["ROC-AUC", "AP"]
    assert "AP = average precision" in notes.texts[0].get_text()
    assert "b = constant predictions" in notes.texts[0].get_text()
    table = key.tables[0]
    assert [table[i, 0].get_text().get_text() for i in range(1, 6)] == _legend(ax)
    assert [table[i, 6].get_text().get_text() for i in range(1, 6)] == ["1/3b", "2/3b", "1/3b", "3/3", "0/3b"]
    bars = [c for c in ax.containers if isinstance(c, BarContainer)]
    assert len(bars) == 34
    markers = [line for line in ax.lines if line.get_marker() == "o"]
    for i, row in enumerate(rows):
        for j, metric in enumerate(renderer.METRICS):
            pos = j + (i - 2) * 0.16
            match = [b for b in bars if b[0].get_x() + b[0].get_width() / 2 == pytest.approx(pos)]
            dots = [m for m in markers if m.get_xdata()[0] == pytest.approx(pos)]
            mean, sd = row[f"{metric}_mean"], row[f"{metric}_std"]
            if mean is None:
                assert not match and not dots
                continue
            bar, = match
            assert bar[0].get_height() == pytest.approx(mean)
            if sd is None:
                assert bar.errorbar is None
            else:
                segment, = bar.errorbar.lines[2][0].get_segments()
                assert segment[:, 1] == pytest.approx([mean - sd, mean + sd])
            if sd in (None, 0):
                dot, = dots
                assert dot.get_ydata()[0] == pytest.approx(mean)
                assert (dot.get_markerfacecolor() == "white") == (sd is None)


def test_undefined_and_negative_only_panel(tmp_path, figures):
    empty = bench.point_metrics([], [], include_curves=True)
    metrics = {key: bench.seed_summary([empty], key) for key in renderer.METRICS}
    rows = renderer.summary_rows({"aggregate": {LR: metrics}})
    with warnings.catch_warnings():
        warnings.filterwarnings("error", message="No artists.*")
        renderer.plot_metric_summary(rows, tmp_path, "random")
        renderer.plot_seed_curves({LR: empty}, tmp_path, "42", "random")
    ax = figures["benchmark"].axes[0]
    assert not ax.patches and ax.get_legend() is None and ax.texts[0].get_text() == "No available metrics"
    assert not figures["pr"].axes[0].lines and len(figures["roc"].axes[0].lines) == 1
    assert "no evaluable rows" in figures["benchmark"].axes[-1].texts[0].get_text()
    # Display stress input only. No E panel is claimed to have only this metric.
    metrics["mcc"] = {"mean": -0.25, "sample_std": 0}
    renderer.plot_metric_summary(renderer.summary_rows({"aggregate": {LR: metrics}}), tmp_path, "random")
    ax = figures["benchmark"].axes[0]
    assert len(ax.patches) == 1 and ax.patches[0].get_height() == -0.25
    assert ax.get_ylim()[0] < -0.25 < 0 < ax.get_ylim()[1]
