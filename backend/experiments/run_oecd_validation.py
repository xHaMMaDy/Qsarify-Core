"""Run frozen target-specific OECD-oriented model evidence.

The runner trains one Random Forest per target with no target one-hot feature,
uses a scaffold-disjoint internal split, and optionally evaluates an external
target-matched CSV without refitting preprocessing. Without ``--external-input``
the output is explicitly marked ``NOT_VALIDATED``.
"""

from __future__ import annotations

import argparse
import json
import platform
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd
import numpy as np
import sklearn
from rdkit import rdBase
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer

if __package__:
    from . import run_benchmark as benchmark
else:
    import run_benchmark as benchmark

from services.applicability_domain import max_tanimoto_similarity, pack_fingerprint_matrix, similarity_status
from services.evaluation import bootstrap_intervals


TARGETS = ["AChE", "BACE1", "COX-2", "MAO-B", "VISFATIN"]
MECHANISTIC_CONTEXT = {
    "AChE": "Acetylcholinesterase hydrolyses acetylcholine and has catalytic/peripheral anionic-site context; the model endpoint is an activity classification, not a mechanistic assay model.",
    "BACE1": "Beta-secretase 1 cleaves amyloid precursor protein and has an aspartyl catalytic dyad and flap region; the model endpoint does not establish substrate-specific or pathway mechanism.",
    "COX-2": "Cyclooxygenase-2 has a catalytic channel and a side-pocket context involving residues such as Arg120/Tyr355; assay context and inhibitor mechanism are not harmonised here.",
    "MAO-B": "Monoamine oxidase B contains an FAD-dependent active site and aromatic-cage context; the model endpoint does not distinguish reversible from mechanism-based inhibition.",
    "VISFATIN": "Visfatin/NAMPT participates in NAD biosynthesis and has a nicotinamide-pocket context; the model endpoint does not establish cellular pathway activity or mechanism.",
}


def bootstrap_confidence_intervals(y_true, y_pred, scores, *, seed: int, replicates: int = 2000,
                                   class_order=None) -> dict:
    return bootstrap_intervals(y_true, y_pred, scores, seed=seed, replicates=replicates,
                               class_order=class_order)


def external_panel(model, features, truth, similarity, *, seed):
    predictions, scores, order = benchmark.prediction_inputs(model, features)
    metrics = benchmark.point_metrics(truth, predictions, scores, class_order=order, include_curves=True)
    ci = bootstrap_confidence_intervals(truth, predictions, scores, seed=seed, class_order=order)
    metrics["bootstrap_confidence_intervals"] = ci.pop("intervals")
    metrics["bootstrap_support"] = ci

    similarity = np.asarray(similarity, dtype=float)
    if similarity.shape != (len(truth),) or not np.isfinite(similarity).all():
        raise ValueError("Expected one finite similarity per external row")
    statuses = np.asarray([similarity_status(value) for value in similarity], dtype=object)
    strata = {}
    for status in ("IN_DOMAIN", "BORDERLINE", "OUT_OF_DOMAIN"):
        positions = np.flatnonzero(statuses == status)
        n = len(positions)
        strata[status] = {
            "n": n,
            "coverage": n / len(truth) if len(truth) else None,
            "median_max_similarity": float(np.median(similarity[positions])) if n else None,
            "metrics": benchmark.point_metrics(
                np.asarray(truth)[positions], np.asarray(predictions)[positions],
                benchmark.score_subset(scores, metrics, positions), class_order=order,
            ),
        }
    status = metrics["eligibility_reason"]
    if metrics["eligible"]:
        status = "COMPLETED_WITH_UNAVAILABLE_METRICS" if metrics["metric_reasons"] else "COMPLETED"
    return {
        "status": status,
        "rows": len(truth),
        "class_distribution": metrics["counts"]["actual"],
        "metrics": metrics,
        "applicability_domain": {
            "thresholds": {"IN_DOMAIN": ">=0.50", "BORDERLINE": "0.30-<0.50", "OUT_OF_DOMAIN": "<0.30"},
            "coverage": {status: row["coverage"] for status, row in strata.items()},
            "median_max_similarity": float(np.median(similarity)) if len(truth) else None,
            "performance_by_status": strata,
        },
    }


def fit_target_model(frame: pd.DataFrame, target: str, seed: int, threshold_nm: float | None) -> tuple[dict, object, SimpleImputer, np.ndarray]:
    target_frame = frame.loc[frame["target_name"] == target].copy()
    X, y, feature_metadata = benchmark.build_features(
        target_frame,
        fingerprint_type="Morgan",
        fingerprint_radius=3,
        fingerprint_bits=2048,
        descriptor_names=benchmark.DEFAULT_DESCRIPTOR_NAMES,
        one_hot_column=None,
        split_test_size=0.2,
        split_seed=seed,
        split_strategy="scaffold",
        activity_threshold_nm=threshold_nm,
    )
    train_indices, test_indices = benchmark.get_split_indices(
        X.index.to_numpy(),
        y,
        test_size=0.2,
        seed=seed,
        split_strategy="scaffold",
        groups=X.attrs.get("scaffold_keys"),
    )
    scaffolds = X.attrs["scaffold_keys"]
    overlap_count = len(set(scaffolds.loc[train_indices]) & set(scaffolds.loc[test_indices]))
    if overlap_count:
        raise ValueError(f"Scaffold overlap detected for {target}.")
    X_train_raw, X_test_raw = X.loc[train_indices], X.loc[test_indices]
    y_train, y_test = y.loc[train_indices], y.loc[test_indices]
    imputer = SimpleImputer(strategy="mean")
    X_train = pd.DataFrame(imputer.fit_transform(X_train_raw), columns=X.columns, index=X_train_raw.index)
    X_test = pd.DataFrame(imputer.transform(X_test_raw), columns=X.columns, index=X_test_raw.index)
    model = RandomForestClassifier(n_estimators=200, random_state=seed, n_jobs=-1)
    model.fit(X_train, y_train)
    predictions, scores, order = benchmark.prediction_inputs(model, X_test)
    metrics = benchmark.point_metrics(y_test, predictions, scores, class_order=order, include_curves=True)
    evidence = {
        "target": target,
        "model": "RandomForestClassifier",
        "seed": seed,
        "split_strategy": "scaffold",
        "scaffold_overlap_groups": overlap_count,
        "data_audit": feature_metadata["data_audit"],
        "train_rows": int(len(X_train)),
        "test_rows": int(len(X_test)),
        "feature_count": int(feature_metadata["feature_count"]),
        "feature_order": feature_metadata["feature_order"],
        "metrics": metrics,
        "class_distribution": {str(k): int(v) for k, v in y.value_counts().sort_index().items()},
        "mechanistic_interpretation": {
            "status": "PRELIMINARY",
            "target_context": MECHANISTIC_CONTEXT[target],
            "descriptor_feature_importance": {
                name: float(value) for name, value in zip(benchmark.DEFAULT_DESCRIPTOR_NAMES, model.feature_importances_[-len(benchmark.DEFAULT_DESCRIPTOR_NAMES):])
            },
            "limitation": "Feature importance is descriptive and does not prove a causal or mechanistic relationship.",
        },
    }
    training_fingerprints = pack_fingerprint_matrix(X_train_raw.iloc[:, :2048].to_numpy(dtype=np.uint8))
    return evidence, model, imputer, training_fingerprints


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--external-input", type=Path, default=None)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--activity-threshold-nm", type=float, help="Override the saved activity cutoff in nM")
    args = parser.parse_args()

    input_path = args.input.resolve()
    output_dir = args.output.resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    frame = pd.read_csv(input_path, low_memory=False)
    external = pd.read_csv(args.external_input.resolve(), low_memory=False) if args.external_input and args.external_input.is_file() else None

    profiles = {}
    for target in TARGETS:
        evidence, model, imputer, training_fingerprints = fit_target_model(frame, target, args.seed, args.activity_threshold_nm)
        if external is not None:
            external_target = external.loc[external["target_name"] == target].copy()
            if not external_target.empty:
                external_X, external_y, external_feature_metadata = benchmark.build_features(
                    external_target,
                    fingerprint_type="Morgan",
                    fingerprint_radius=3,
                    fingerprint_bits=2048,
                    descriptor_names=benchmark.DEFAULT_DESCRIPTOR_NAMES,
                    one_hot_column=None,
                    split_test_size=0.2,
                    split_seed=args.seed,
                    split_strategy="random",
                    activity_threshold_nm=args.activity_threshold_nm,
                )
                external_features = pd.DataFrame(imputer.transform(external_X), columns=external_X.columns, index=external_X.index)
                similarity = [
                    max_tanimoto_similarity(row[:2048], training_fingerprints)
                    for row in external_X.to_numpy(dtype=np.uint8)
                ]
                evidence["external_validation"] = external_panel(
                    model, external_features, external_y, similarity,
                    seed=args.seed + TARGETS.index(target) * 1000,
                )
                evidence["external_validation"]["data_audit"] = external_feature_metadata["data_audit"]
            else:
                evidence["external_validation"] = {"status": "MISSING_TARGET_ROWS"}
        else:
            evidence["external_validation"] = {
                "status": "MISSING_EXTERNAL_DATASET",
                "message": "Internal scaffold evidence is not external validation.",
            }
        profiles[target] = evidence

    target_cutoffs = {profile["data_audit"]["activity_threshold_nm"] for profile in profiles.values()}
    payload = {
        "created_at": datetime.now(timezone.utc).isoformat(),
        "status": (
            "EXTERNAL_VALIDATION_COMPLETE"
            if external is not None
            and all(profile.get("external_validation", {}).get("status") == "COMPLETED" for profile in profiles.values())
            else "EXTERNAL_VALIDATION_PARTIAL"
            if external is not None
            else "NOT_VALIDATED"
        ),
        "input": {"path": benchmark.portable_project_path(input_path), "sha256": benchmark.sha256_file(input_path), "rows": int(len(frame))},
        "external_input": {"path": benchmark.portable_project_path(args.external_input), "sha256": benchmark.sha256_file(args.external_input.resolve())} if external is not None else None,
        "configuration": {
            "targets": TARGETS,
            "model": "RandomForestClassifier",
            "n_estimators": 200,
            "seed": args.seed,
            "activity_threshold_nm": next(iter(target_cutoffs)) if len(target_cutoffs) == 1 else None,
            "fingerprint": "Morgan radius 3, 2048 bits",
            "descriptors": benchmark.DEFAULT_DESCRIPTOR_NAMES,
            "one_hot_column": None,
            "external_bootstrap": {"replicates": 2000, "interval": "percentile 95%", "seed_offset_by_target": 1000},
        },
        "profiles": profiles,
        "software": {"python": platform.python_version(), "scikit_learn": sklearn.__version__, "rdkit": rdBase.rdkitVersion},
    }
    (output_dir / "target_model_evidence.json").write_text(json.dumps(payload, allow_nan=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(json.dumps({"output": str(output_dir), "status": payload["status"], "targets": TARGETS}, allow_nan=False, indent=2))


if __name__ == "__main__":
    main()
