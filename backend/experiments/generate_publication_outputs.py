"""Generate manuscript-supporting tables and figures from benchmark outputs.

This script deliberately consumes existing benchmark artefacts rather than
retraining models.  It produces deterministic, publication-friendly CSV/TeX
tables and PNG figures, together with a manifest that records the input
checksums and plotting configuration.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import platform
from datetime import datetime, timezone
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd


METRICS = ["accuracy", "balanced_accuracy", "precision", "recall", "f1", "mcc", "roc_auc", "pr_auc"]
MODEL_ORDER = ["LogisticRegression", "RandomForestClassifier", "GradientBoostingClassifier", "SVC", "MLPClassifier"]
COLORS = ["#0072b2", "#d55e00", "#00845f", "#8b4593", "#a36c00", "#374151", "#c33365", "#427e91"]
MODEL_LABELS = {
    "LogisticRegression": "Logistic regression",
    "RandomForestClassifier": "Random forest",
    "GradientBoostingClassifier": "Gradient boosting",
    "SVC": "SVC",
    "MLPClassifier": "MLP",
}
METRIC_LABELS = {
    "accuracy": "Accuracy",
    "balanced_accuracy": "Balanced accuracy",
    "precision": "Precision",
    "recall": "Recall",
    "f1": "F1",
    "mcc": "MCC",
    "roc_auc": "ROC-AUC",
    "pr_auc": "AP",
}


_path_anchor = Path(__file__).resolve().parents[1]
if (_path_anchor / "app.py").is_file():
    PROJECT_ROOT = _path_anchor.parent
else:
    PROJECT_ROOT = _path_anchor


def portable_project_path(path: Path) -> str:
    """Return a repository-relative path for portable output manifests."""
    try:
        return path.relative_to(PROJECT_ROOT).as_posix()
    except ValueError:
        return path.name


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def load_json(path: Path) -> dict:
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


def _finite_number(value: object) -> float | None:
    """Return a finite numeric value without turning missing data into zero."""
    if isinstance(value, bool) or not isinstance(value, (int, float, np.integer, np.floating)):
        return None
    number = float(value)
    return number if math.isfinite(number) else None


def _metric_payload(values: dict, metric: str) -> dict:
    """Normalize current structured and historical metric records.

    E's structured records store a metric as an object with ``mean``,
    ``sample_std`` and support metadata.  Historical summaries store the same
    object without support fields.  A few archived producers stored a scalar,
    so that form remains readable as a legacy point estimate.
    """
    raw = values.get(metric)
    if isinstance(raw, dict):
        mean = _finite_number(raw.get("mean"))
        if "mean" not in raw and "value" in raw:
            mean = _finite_number(raw.get("value"))
        sample_std = _finite_number(raw.get("sample_std", raw.get("std")))
        if sample_std is not None and sample_std < 0:
            sample_std = None
        coverage = raw.get("coverage")
        attempted = raw.get("attempted")
        valid = raw.get("valid")
        invalid = raw.get("invalid")
        reason = raw.get("mean_reason") if mean is None else None
        if reason is None and mean is None:
            reason = raw.get("reason")
        return {
            "mean": mean,
            "sample_std": sample_std,
            "coverage": coverage,
            "attempted": attempted,
            "valid": valid,
            "invalid": invalid,
            "invalid_reasons": raw.get("invalid_reasons", {}),
            "reason": reason,
            "mean_reason": raw.get("mean_reason"),
            "sample_std_reason": raw.get("sample_std_reason"),
            "values": raw.get("values"),
            "reasons": raw.get("reasons"),
            "legacy": not any(key in raw for key in ("coverage", "attempted", "valid", "invalid", "mean_reason", "sample_std_reason")),
        }
    return {
        "mean": _finite_number(raw),
        "sample_std": None,
        "coverage": None,
        "attempted": None,
        "valid": None,
        "invalid": None,
        "invalid_reasons": {},
        "reason": None,
        "mean_reason": None,
        "sample_std_reason": None,
        "values": None,
        "reasons": None,
        "legacy": True,
    }


def _model_order(records: dict) -> list[str]:
    return [name for name in MODEL_ORDER if name in records] + sorted(set(records) - set(MODEL_ORDER))


def summary_rows(summary: dict) -> list[dict]:
    rows = []
    aggregate = summary.get("aggregate", {})
    for model in _model_order(aggregate):
        values = aggregate[model]
        if not isinstance(values, dict):
            raise ValueError(f"Aggregate for {model} must be an object.")
        row = {"model": model, "model_label": MODEL_LABELS.get(model, model)}
        for metric in METRICS:
            if metric not in values:
                raise ValueError(f"Repeated summary is missing metric '{metric}' for {model}.")
            payload = _metric_payload(values, metric)
            for key in ("mean", "sample_std", "coverage", "attempted", "valid", "invalid", "reason", "mean_reason", "sample_std_reason", "invalid_reasons", "values", "reasons", "legacy"):
                row[f"{metric}_{key}"] = payload[key]
            # ``*_std`` is the historical CSV/API spelling.  Keep it as an
            # alias while exposing the structured field as ``*_sample_std``.
            row[f"{metric}_std"] = payload["sample_std"]
        row["policy_version"] = summary.get("policy_version")
        rows.append(row)
    if not rows:
        raise ValueError("Repeated summary contains no model aggregates.")
    return rows


def write_table(rows: list[dict], output_dir: Path) -> Path:
    columns = ["model", "model_label"]
    for metric in METRICS:
        columns.extend(
            [
                f"{metric}_mean",
                f"{metric}_std",
                f"{metric}_coverage",
                f"{metric}_attempted",
                f"{metric}_valid",
                f"{metric}_invalid",
                f"{metric}_reason",
                f"{metric}_mean_reason",
                f"{metric}_sample_std_reason",
                f"{metric}_invalid_reasons",
                f"{metric}_legacy",
            ]
        )
    columns.append("policy_version")
    frame = pd.DataFrame(rows, columns=columns)
    # Aligned per-seed values and reasons stay in the hashed source summary.
    for metric in METRICS:
        frame[f"{metric}_invalid_reasons"] = [
            "" if row[f"{metric}_legacy"] else json.dumps(row[f"{metric}_invalid_reasons"], sort_keys=True)
            for row in rows
        ]
    csv_path = output_dir / "benchmark_summary.csv"
    frame.to_csv(csv_path, index=False, float_format="%.8f")

    support, notes = _support_key(rows)
    lines = [
        r"\begin{minipage}{\linewidth}\footnotesize",
        r"\centering\setlength{\tabcolsep}{2pt}",
        r"\begin{tabular}{@{}lcccc@{}}",
        r"\toprule",
    ]
    # Two four-metric panels fit an ordinary article text block at readable size.
    for start in (0, 4):
        metrics = METRICS[start:start + 4]
        labels = [METRIC_LABELS[m].replace("Balanced accuracy", "Balanced acc.") for m in metrics]
        lines.append(" & ".join(["Model", *labels]) + r" \\")
        lines.append(r"\midrule")
        for row, counts in zip(rows, support):
            values = [_format_display_value(row, m) for m in metrics]
            lines.append(" & ".join([_tex_escape(row["model_label"]), *values]) + r" \\")
            if counts:
                lines.append(" & ".join(["Seeds", *counts[start:start + 4]]) + r" \\")
        lines.append(r"\midrule" if start == 0 else r"\bottomrule")
    lines.extend([
        r"\end{tabular}\par\smallskip\raggedright",
        r"Mean $\pm$ sample SD. A lone value has unavailable SD. An em dash marks an unavailable mean.\par",
        *[_tex_escape(note) + r"\par" for note in notes],
        r"\end{minipage}", "",
    ])
    (output_dir / "benchmark_summary.tex").write_text("\n".join(lines), encoding="utf-8")
    return csv_path


def _tex_escape(text: str) -> str:
    special = {"\\": r"\textbackslash{}", "~": r"\textasciitilde{}", "^": r"\textasciicircum{}"}
    return "".join(special.get(char, "\\" + char if char in "#$%&_{}" else char) for char in text)


def _support_key(rows: list[dict]) -> tuple[list[list[str]], list[str]]:
    """Share the same seed counts and reason codes across the table and figure."""
    codes = {}
    counts = []
    legacy = False
    for row in rows:
        cells = []
        for metric in METRICS:
            valid, attempted = row[f"{metric}_valid"], row[f"{metric}_attempted"]
            if valid is None or attempted is None:
                cells.append("n/a")
                legacy = True
                continue
            reasons = sorted(row[f"{metric}_invalid_reasons"])
            suffix = ""
            for reason in reasons:
                if reason not in codes:
                    codes[reason] = chr(ord("a") + len(codes))
                suffix += codes[reason]
            cells.append(f"{valid}/{attempted}{suffix}")
        counts.append(cells)
    notes = ["AP = average precision."]
    if any(cell != "n/a" for cells in counts for cell in cells):
        notes.append("Seeds = valid/attempted. A mean requires one valid seed and sample SD requires two.")
    else:
        counts = [[] for _ in rows]
    if legacy:
        notes.append("Seed support unavailable for historical values" + (" (n/a)." if any(counts) else "."))
    # Keep each explanation intact at publication width, including in the raster output.
    line = ""
    for reason, code in codes.items():
        entry = f"{code} = {reason.lower().replace('_', ' ')}."
        if len(line) + len(entry) > 77:
            notes.append(line)
            line = ""
        line = (line + "   " + entry).strip()
    if line:
        notes.append(line)
    return counts, notes


def _format_display_value(row: dict, metric: str) -> str:
    mean = row.get(f"{metric}_mean")
    std = row.get(f"{metric}_std")
    if mean is None:
        return "—"
    if std is None:
        return f"{mean:.3f}"
    return f"{mean:.3f} $\\pm$ {std:.3f}"


def _split_label(split_strategy: str) -> tuple[str, str]:
    if split_strategy == "scaffold":
        return "scaffold", "scaffold-disjoint"
    if split_strategy == "random":
        return "random", "stratified random"
    safe = split_strategy.replace(" ", "-").lower()
    return safe, split_strategy


def plot_metric_summary(rows: list[dict], output_dir: Path, split_strategy: str) -> Path:
    file_label, display_label = _split_label(split_strategy)
    labels = [METRIC_LABELS[m].replace("Balanced accuracy", "Balanced\naccuracy") for m in METRICS]
    support, notes = _support_key(rows)
    x = np.arange(len(METRICS))
    width = 0.8 / len(rows)
    has_data = any(row[f"{metric}_mean"] is not None for row in rows for metric in METRICS)
    if has_data:
        notes.insert(0, "Open circle = SD unavailable. Filled circle = SD exactly zero. Whiskers show nonzero SD.")
    heights = [4.2, 0.21 * len(notes)]
    if any(support):
        heights.insert(1, 0.26 * (1 + len(rows)))
    fig = plt.figure(figsize=(8.8, sum(heights) + 0.4), constrained_layout=True)
    grid = fig.add_gridspec(len(heights), 1, height_ratios=heights)
    ax = fig.add_subplot(grid[0])
    extents = [0.0]
    for index, row in enumerate(rows):
        positions = x + (index - (len(rows) - 1) / 2) * width
        color = COLORS[index % len(COLORS)]
        label = row["model_label"]
        for position, metric in zip(positions, METRICS):
            mean = row[f"{metric}_mean"]
            if mean is None:
                continue
            std = row[f"{metric}_std"]
            ax.bar(position, mean, width, yerr=std, capsize=2, label=label,
                   color=color, edgecolor="white", linewidth=0.5)
            label = "_nolegend_"
            if std is None or std == 0:
                # Mark even an exactly zero or visually subpixel bar at its actual height.
                ax.plot(position, mean, "o", ms=5, mec=color, mew=1.5,
                        mfc="white" if std is None else color, zorder=4)
            extents.extend([mean - (std or 0), mean + (std or 0)])
    ax.set_xticks(x, labels)
    ax.set_xlim(-0.5, len(METRICS) - 0.5)
    if has_data:
        low, high = min(extents), max(extents)
        margin = max(high - low, 0.1) * 0.08
        ax.set_ylim(low - margin, high + margin)
        ax.axhline(0, color="#374151", lw=0.7, zorder=0)
        ax.legend(frameon=False, loc="lower center", bbox_to_anchor=(0.5, 1),
                  ncols=min(len(rows), 5), fontsize=10, columnspacing=1, handlelength=1.3)
    else:
        ax.set_ylim(0, 1)
        ax.text(0.5, 0.5, "No available metrics", ha="center", va="center", transform=ax.transAxes)
    ax.set_ylabel("Score (mean ± sample SD)")
    fig.suptitle(f"Repeated {display_label} benchmark")
    ax.set_axisbelow(True)
    ax.grid(axis="y", alpha=0.25)
    if any(support):
        key = fig.add_subplot(grid[1])
        key.axis("off")
        table = key.table(
            cellText=[[row["model_label"], *cells] for row, cells in zip(rows, support)],
            colLabels=["Seeds", *[label.replace("\naccuracy", " acc.") for label in labels]],
            colWidths=[0.22, 0.10, 0.14, 0.11, 0.09, 0.07, 0.08, 0.11, 0.08],
            cellLoc="center", bbox=[0, 0, 1, 1], edges="horizontal",
        )
        table.auto_set_font_size(False)
        table.set_fontsize(10)
        for (r, c), cell in table.get_celld().items():
            cell.set_edgecolor("#cbd5e1")
            cell.set_linewidth(0.5)
            if r == 0:
                cell.set_text_props(weight="bold")
            if c == 0:
                cell.set_text_props(ha="left")
    footer = fig.add_subplot(grid[-1])
    footer.axis("off")
    footer.text(0, 0.5, "\n".join(notes), va="center", fontsize=10.5, linespacing=1.35)
    path = output_dir / f"benchmark_metrics_{file_label}_repeated.png"
    fig.savefig(path, dpi=220, metadata={"Software": "QSARify publication-output generator"})
    plt.close(fig)
    return path


def _seed_models(results: dict) -> list[str]:
    # Legacy seed files may also contain explicit reference scalars or baseline objects.
    return [
        model for model in _model_order(results)
        if model not in {"baselines", "majority_class", "prevalence", "no_skill_pr_auc"}
        and isinstance(results[model], dict)
    ]


def plot_seed_curves(
    results: dict, output_dir: Path, seed: str, split_strategy: str,
    *, prevalence: float | None = None, summary_order: list[str] | None = None,
) -> tuple[Path, Path]:
    file_label, display_label = _split_label(split_strategy)
    models = _seed_models(results)
    # Reserve a color slot even for a model with no available curve in this seed.
    order = list(dict.fromkeys((summary_order or []) + models))
    styles = ["-", (0, (5, 3)), (0, (1, 2)), (0, (6, 2, 1, 2)), (0, (3, 1, 1, 1))]
    if prevalence is None:
        prevalence = _prevalence_reference(results)
    paths = []
    for kind, x_key, y_key, xlabel, ylabel, title in (
        ("roc", "fpr", "tpr", "False-positive rate", "True-positive rate", "ROC"),
        ("pr", "recall", "precision", "Recall", "Precision", "Precision–recall"),
    ):
        fig, ax = plt.subplots(figsize=(6.5, 5.2), constrained_layout=True)
        for model in models:
            payload = results[model]
            points = _curve_points(payload.get(f"{kind}_curve"), x_key, y_key)
            if points:
                label = _curve_label(payload, f"{kind}_auc", MODEL_LABELS.get(model, model))
                index = order.index(model)
                ax.plot(*points, color=COLORS[index % len(COLORS)], label=label, lw=2,
                        linestyle=styles[index % len(styles)])
        if not ax.lines:
            ax.text(0.5, 0.6, "No available curves", transform=ax.transAxes, ha="center")
        if kind == "roc":
            ax.plot([0, 1], [0, 1], "--", color="#64748b", linewidth=1)
        elif prevalence is not None:
            ax.axhline(prevalence, linestyle="--", color="#64748b", linewidth=1.5,
                       label=f"No-skill prevalence ({prevalence:.3f})")
        ax.set(xlabel=xlabel, ylabel=ylabel, title=f"{title} curves ({display_label} seed {seed})",
               xlim=(-0.02, 1.02), ylim=(-0.03, 1.03))
        ax.grid(alpha=0.25)
        if ax.get_legend_handles_labels()[0]:
            ax.legend(frameon=False, fontsize=9, loc="upper center", bbox_to_anchor=(0.5, -0.14), ncols=2)
        path = output_dir / f"{kind}_curves_{file_label}_seed_{seed}.png"
        fig.savefig(path, dpi=220, metadata={"Software": "QSARify publication-output generator"})
        plt.close(fig)
        paths.append(path)
    return paths[0], paths[1]


def _curve_points(curve: object, x_key: str, y_key: str) -> tuple[list[float], list[float]] | None:
    if not isinstance(curve, dict):
        return None
    x_values, y_values = curve.get(x_key), curve.get(y_key)
    if not isinstance(x_values, list) or not isinstance(y_values, list) or len(x_values) != len(y_values) or len(x_values) < 2:
        return None
    x = [_finite_number(value) for value in x_values]
    y = [_finite_number(value) for value in y_values]
    if any(value is None for value in (*x, *y)):
        return None
    return x, y


def _curve_label(payload: dict, metric: str, label: str) -> str:
    value = _finite_number(payload.get(metric))
    statistic = "AP" if metric == "pr_auc" else "ROC AUC"
    return f"{label} ({statistic}={value:.3f})" if value is not None else label


def _prevalence_reference(record: dict) -> float | None:
    """Accept only explicit, scalar seed references. Never unwrap an aggregate mean."""
    baselines = record.get("baselines")
    nested = baselines.get("majority_class") if isinstance(baselines, dict) else None
    for source in (nested, record, record.get("majority_class")):
        if isinstance(source, dict):
            value = _finite_number(source.get("no_skill_pr_auc"))
            if value is not None:
                return value
    return _finite_number(record.get("prevalence"))


def _seed_prevalence(summary: dict, seed: str) -> float | None:
    runs = summary.get("runs")
    run = runs.get(seed) if isinstance(runs, dict) else None
    manifest = run.get("manifest") if isinstance(run, dict) else None
    if not isinstance(manifest, dict):
        return None
    if str(manifest.get("configuration", {}).get("seed", seed)) != seed:
        raise ValueError(f"Run manifest does not match seed {seed}.")
    return _prevalence_reference(manifest)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repeated-summary", type=Path, required=True)
    parser.add_argument("--seed-results", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()

    summary_path = args.repeated_summary.resolve()
    seed_results_path = args.seed_results.resolve()
    output_dir = args.output.resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    summary = load_json(summary_path)
    seed_results = load_json(seed_results_path)
    rows = summary_rows(summary)
    split_strategy = summary.get("split_strategy", "unknown")
    seed = seed_results_path.parent.name.removeprefix("seed-")
    prevalence = _seed_prevalence(summary, seed)
    if prevalence is None:
        prevalence = _prevalence_reference(seed_results)
    order = [row["model"] for row in rows]
    write_table(rows, output_dir)
    plot_metric_summary(rows, output_dir, split_strategy)
    plot_seed_curves(seed_results, output_dir, seed, split_strategy, prevalence=prevalence, summary_order=order)

    seed_models = _seed_models(seed_results)
    manifest = {
        "created_at": datetime.now(timezone.utc).isoformat(),
        "inputs": {
            "repeated_summary": {"path": portable_project_path(summary_path), "sha256": sha256_file(summary_path)},
            "seed_results": {"path": portable_project_path(seed_results_path), "sha256": sha256_file(seed_results_path)},
        },
        "configuration": {
            "metrics": METRICS,
            "model_order": order,
            "seed_model_order": seed_models,
            "no_skill_pr_auc": prevalence,
            "pr_auc_statistic": "average precision",
            "seed_curve_reasons": {
                model: seed_results[model].get("curve_reasons", {}) for model in seed_models
            },
            "seed_detail_source": "When present, aggregate[model][metric].values and reasons align with repeated_summary.seeds",
            "seed": seed,
            "split_strategy": split_strategy,
            "matplotlib_backend": "Agg",
        },
        "software": {
            "python": platform.python_version(),
            "matplotlib": matplotlib.__version__,
            "numpy": np.__version__,
            "pandas": pd.__version__,
        },
        "outputs": sorted(path.name for path in output_dir.iterdir() if path.is_file()),
    }
    (output_dir / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
