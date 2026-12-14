"""Run a reproducible QSARify benchmark from a labelled compound table.

Expected input columns:
    smiles, bioactivity_class

Optional categorical target columns can be included with --one-hot-column.
The output directory contains the exact configuration, input checksum,
software versions, per-model metrics, and (optionally) serialized models.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import platform
import statistics
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
from imblearn.combine import SMOTETomek
from imblearn.over_sampling import SMOTE
from sklearn.impute import SimpleImputer
from sklearn.model_selection import train_test_split
from sklearn.model_selection import GroupShuffleSplit
from sklearn.preprocessing import OneHotEncoder
from rdkit import Chem, rdBase
from rdkit.Chem.Scaffolds import MurckoScaffold

BACKEND_DIR = Path(__file__).resolve().parents[1]
if not (BACKEND_DIR / "app.py").is_file():
    BACKEND_DIR = BACKEND_DIR.parent / "source" / "backend"
PROJECT_ROOT = BACKEND_DIR.parent
if PROJECT_ROOT.name.lower() == "source":
    PROJECT_ROOT = PROJECT_ROOT.parent
sys.path.insert(0, str(BACKEND_DIR))

from app import calculate_descriptors, get_fingerprints, get_models  # noqa: E402
from services.activity_curation import (  # noqa: E402
    DEFAULT_ACTIVITY_THRESHOLD_NM,
    LEGACY_ALIAS_COUNT,
    TARGET_IDENTITY_FIELDS,
    activity_threshold,
    curate_activity_records,
    has_activity,
    normalize_activity_records,
)
from services.curation import curate_smiles  # noqa: E402
from services.evaluation import METRICS, evaluate_binary  # noqa: E402


DEFAULT_DESCRIPTOR_NAMES = ["MolWt", "MolLogP", "NumHDonors", "NumHAcceptors", "TPSA"]
DEFAULT_MODELS = [
    "LogisticRegression",
    "RandomForestClassifier",
    "GradientBoostingClassifier",
    "SVC",
    "MLPClassifier",
]


def parse_smiles(value):
    """Return an RDKit molecule or None for missing/non-string SMILES."""
    curated = curate_smiles(value)
    return Chem.MolFromSmiles(curated) if curated is not None else None


def canonical_smiles(value):
    """Return a canonical SMILES string or ``None`` for an invalid value."""
    molecule = parse_smiles(value)
    return Chem.MolToSmiles(molecule, canonical=True) if molecule is not None else None


def load_benchmark_input(path: Path) -> pd.DataFrame | list[dict]:
    """Read a CSV or a saved workspace dataset with its collection cutoff."""
    if path.suffix.lower() != ".json":
        return pd.read_csv(path, low_memory=False)
    dataset = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(dataset, dict) or not isinstance(dataset.get("records"), list) or not all(
        isinstance(row, dict) for row in dataset["records"]
    ):
        raise ValueError("Workspace input must contain a records array of objects.")
    config = dataset.get("collection_config", {})
    if not isinstance(config, dict):
        raise ValueError("collection_config must be an object.")
    saved_cutoff = config.get("threshold_nm")
    return [
        {**row, "activity_threshold_nm": saved_cutoff}
        if has_activity(row) and row.get("activity_threshold_nm") is None and saved_cutoff is not None else row
        for row in dataset["records"]
    ]


def prepare_benchmark_frame(
    frame: pd.DataFrame | list[dict],
    *,
    one_hot_column: str | None,
    activity_threshold_nm: float | None = None,
) -> tuple[pd.DataFrame, dict]:
    """Curate activity tables or collapse consistent legacy class-only rows."""
    class_table = isinstance(frame, pd.DataFrame)
    if class_table:
        raw = frame.astype(object).where(frame.notna(), None).to_dict("records")
    else:
        raw, frame = frame, pd.DataFrame(frame)
    if "smiles" not in frame:
        raise ValueError("Input is missing required column: smiles")
    # CSV tables use this benchmark's classification schema. Saved workspace
    # records can also serve regression and must carry their own evidence.
    raw, aliases = normalize_activity_records(raw, task_type="classification" if class_table else None)
    if raw:
        frame = pd.DataFrame(raw, index=frame.index)

    measured, class_only = [], []
    for index, row in zip(frame.index, raw):
        if has_activity(row):
            units = row.get("standard_units")
            if units is not None and str(units).strip().lower() != "nm":
                raise ValueError("Benchmark input contains non-nM standard_units; convert units before evaluation.")
            measured.append({**row, "_benchmark_index": index})
        else:
            class_only.append({**row, "_benchmark_index": index})

    dedup_column = "target_name" if "target_name" in frame else one_hot_column
    if measured and "target_name" not in frame:
        dedup_column = next((column for column in TARGET_IDENTITY_FIELDS if column in frame), dedup_column)
    if dedup_column and dedup_column not in frame:
        raise ValueError(f"Deduplication column '{dedup_column}' is not present in the input.")
    group_columns = [dedup_column, "_canonical_smiles"] if dedup_column else ["_canonical_smiles"]

    if measured:
        rows, audit = curate_activity_records(
            measured, class_only_records=class_only, target_column=dedup_column, threshold_nm=activity_threshold_nm,
        )
        audit["dedup_group_columns"] = group_columns
        representatives = pd.DataFrame(rows).set_index("_benchmark_index") if rows else frame.iloc[:0].copy()
        representatives.index.name = frame.index.name
        if class_only:
            representatives = representatives.sort_index()
    else:
        if "bioactivity_class" not in frame:
            raise ValueError("Input is missing required column: bioactivity_class")
        representatives, audit = prepare_labelled_benchmark_frame(frame, group_columns)
        audit.update(
            invalid_activity_rows=0,
            dedup_group_columns=group_columns,
            duplicate_policy="Collapse consistent pre-labelled duplicates; drop conflicting groups.",
            activity_threshold_nm=activity_threshold(activity_threshold_nm),
        )
    if representatives.empty:
        raise ValueError("No valid labelled molecules remain after activity and SMILES validation.")
    audit[LEGACY_ALIAS_COUNT] = aliases
    return representatives, audit


def prepare_labelled_benchmark_frame(frame: pd.DataFrame, group_columns: list[str]) -> tuple[pd.DataFrame, dict]:
    labels = frame.get("bioactivity_class", pd.Series(index=frame.index, dtype=object))
    working = frame.loc[labels.isin(["Active", "Inactive"])].copy()
    rows_after_label_filter = len(working)
    working["_canonical_smiles"] = working["smiles"].map(canonical_smiles)
    working = working.loc[working["_canonical_smiles"].notna()].copy()
    groups = working.groupby(group_columns, dropna=False, sort=False)
    working["_dedup_group"] = groups.ngroup()
    sizes = groups.size()
    conflicts = groups["bioactivity_class"].nunique() > 1 if "bioactivity_class" in working else sizes.astype(bool)
    conflict_groups = set(np.flatnonzero(conflicts.to_numpy()))
    representatives = working.loc[~working["_dedup_group"].isin(conflict_groups)].drop_duplicates("_dedup_group").copy()
    representatives["smiles"] = representatives["_canonical_smiles"]
    audit = {
        "input_rows": len(frame),
        "invalid_label_rows": len(frame) - rows_after_label_filter,
        "invalid_smiles_rows": rows_after_label_filter - len(working),
        "rows_after_activity_filter": rows_after_label_filter,
        "rows_after_smiles_filter": len(working),
        "duplicate_groups_collapsed": int(((sizes > 1) & ~conflicts).sum()),
        "duplicate_rows_collapsed": int((sizes[~conflicts] - 1).sum()),
        "conflicting_duplicate_groups": int(conflicts.sum()),
        "conflicting_duplicate_rows": int(sizes[conflicts].sum()),
        "ambiguous_groups_dropped": int(conflicts.sum()),
        "ambiguous_rows_dropped": int(sizes[conflicts].sum()),
    }
    return representatives.drop(columns=["_canonical_smiles", "_dedup_group"]), audit


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def portable_project_path(path: Path) -> str:
    """Represent a packaged project path without embedding the local checkout."""
    try:
        return path.resolve().relative_to(PROJECT_ROOT.resolve()).as_posix()
    except ValueError:
        return str(path.resolve())


def scaffold_key(molecule) -> str:
    """Return a deterministic Bemis-Murcko scaffold key for a molecule."""
    try:
        scaffold = MurckoScaffold.MurckoScaffoldSmiles(mol=molecule)
        return scaffold or "__acyclic__"
    except Exception:
        return "__invalid__"


def get_split_indices(
    index: np.ndarray,
    y: pd.Series,
    *,
    test_size: float,
    seed: int,
    split_strategy: str,
    groups: pd.Series | None = None,
) -> tuple[np.ndarray, np.ndarray]:
    if split_strategy == "random":
        return train_test_split(index, test_size=test_size, random_state=seed, stratify=y)
    if split_strategy != "scaffold":
        raise ValueError(f"Unknown split strategy: {split_strategy}")
    if groups is None:
        raise ValueError("Scaffold splitting requires scaffold groups.")
    splitter = GroupShuffleSplit(n_splits=1, test_size=test_size, random_state=seed)
    train_positions, test_positions = next(splitter.split(index, y, groups=groups.loc[index].to_numpy()))
    return index[train_positions], index[test_positions]


def build_features(
    frame: pd.DataFrame | list[dict],
    *,
    fingerprint_type: str,
    fingerprint_radius: int,
    fingerprint_bits: int,
    descriptor_names: list[str],
    one_hot_column: str | None,
    split_test_size: float,
    split_seed: int,
    split_strategy: str,
    activity_threshold_nm: float | None = None,
    use_fingerprints: bool = True,
    use_descriptors: bool = True,
) -> tuple[pd.DataFrame, pd.Series, dict]:
    clean, data_audit = prepare_benchmark_frame(
        frame,
        one_hot_column=one_hot_column,
        activity_threshold_nm=activity_threshold_nm,
    )
    # ``prepare_benchmark_frame`` already returns curated canonical SMILES;
    # parse them directly here to avoid repeating expensive tautomer curation.
    clean["mol"] = clean["smiles"].map(
        lambda value: Chem.MolFromSmiles(value) if isinstance(value, str) else None
    )
    clean = clean[clean["mol"].notna()].copy()
    if clean.empty:
        raise ValueError("No valid labelled molecules remain after SMILES validation.")

    y = clean["bioactivity_class"].map({"Active": 1, "Inactive": 0}).astype(int)
    scaffolds = clean["mol"].map(scaffold_key)

    feature_parts: list[pd.DataFrame] = []
    feature_metadata = {
        "fingerprint_type": fingerprint_type,
        "fingerprint_radius": fingerprint_radius,
        "fingerprint_bits": fingerprint_bits,
        "descriptor_names": descriptor_names,
        "one_hot_column": one_hot_column,
        "use_fingerprints": bool(use_fingerprints),
        "use_descriptors": bool(use_descriptors),
        "split_strategy": split_strategy,
        "data_audit": data_audit,
    }

    if use_fingerprints:
        fingerprints = clean["mol"].map(
            lambda mol: get_fingerprints(mol, fingerprint_type, fingerprint_radius, fingerprint_bits)
        )
        feature_parts.append(
            pd.DataFrame(
                [list(fp) for fp in fingerprints],
                index=clean.index,
                columns=[f"fp_{i}" for i in range(fingerprint_bits)],
            )
        )

    # Keep the feature contract identical to the built-in predictor:
    # fingerprints, target one-hot block, then descriptors.  A different
    # block order preserves dimensionality but silently changes predictions.
    if one_hot_column:
        if one_hot_column not in clean.columns:
            raise ValueError(f"One-hot column '{one_hot_column}' is not present in the input.")
        # External and leave-target-out panels require no artificial split.
        train_indices, _ = get_split_indices(
            clean.index.to_numpy(), y, test_size=split_test_size, seed=split_seed,
            split_strategy=split_strategy, groups=scaffolds,
        )
        encoder = OneHotEncoder(handle_unknown="ignore", sparse_output=False)
        train_categories = clean.loc[train_indices, [one_hot_column]].fillna("<missing>")
        all_categories = clean[[one_hot_column]].fillna("<missing>")
        encoder.fit(train_categories)
        encoded = encoder.transform(all_categories)
        feature_parts.append(
            pd.DataFrame(
                encoded,
                index=clean.index,
                columns=encoder.get_feature_names_out([one_hot_column]),
            )
        )
        feature_metadata["one_hot_categories"] = [list(map(str, values)) for values in encoder.categories_]

    if use_descriptors:
        descriptors = clean["mol"].map(lambda mol: calculate_descriptors(mol, descriptor_names))
        feature_parts.append(pd.DataFrame(descriptors.tolist(), index=clean.index, columns=descriptor_names))

    if not feature_parts:
        raise ValueError("At least one feature block must be enabled.")

    X = pd.concat(feature_parts, axis=1)
    X.columns = X.columns.astype(str)
    X.attrs["scaffold_keys"] = scaffolds
    feature_metadata["feature_count"] = int(X.shape[1])
    feature_metadata["feature_order"] = []
    if use_fingerprints:
        feature_metadata["feature_order"].append("fingerprints")
    if one_hot_column:
        feature_metadata["feature_order"].append("one_hot")
    if use_descriptors:
        feature_metadata["feature_order"].append("descriptors")
    feature_metadata["row_count"] = int(X.shape[0])
    feature_metadata["class_distribution"] = {str(k): int(v) for k, v in y.value_counts().sort_index().items()}
    return X, y, feature_metadata


def prepare_split(
    X: pd.DataFrame,
    y: pd.Series,
    *,
    test_size: float,
    seed: int,
    split_strategy: str,
    imputer_strategy: str,
    use_resampling: bool,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.Series, pd.Series, dict]:
    train_indices, test_indices = get_split_indices(
        X.index.to_numpy(), y, test_size=test_size, seed=seed,
        split_strategy=split_strategy, groups=X.attrs.get("scaffold_keys"),
    )
    X_train, X_test = X.loc[train_indices], X.loc[test_indices]
    y_train, y_test = y.loc[train_indices], y.loc[test_indices]
    metadata = {
        "test_size": test_size,
        "seed": seed,
        "imputer_strategy": imputer_strategy,
        "resampling": bool(use_resampling),
        "split_strategy": split_strategy,
        "train_rows_before_resampling": int(len(X_train)),
    }
    if split_strategy == "scaffold":
        scaffold_keys = X.attrs["scaffold_keys"]
        train_scaffolds = set(scaffold_keys.loc[train_indices])
        test_scaffolds = set(scaffold_keys.loc[test_indices])
        metadata["train_scaffold_groups"] = len(train_scaffolds)
        metadata["test_scaffold_groups"] = len(test_scaffolds)
        metadata["scaffold_overlap_groups"] = len(train_scaffolds & test_scaffolds)

    if imputer_strategy == "drop":
        train_valid = ~X_train.isna().any(axis=1)
        test_valid = ~X_test.isna().any(axis=1)
        X_train, y_train = X_train.loc[train_valid], y_train.loc[train_valid]
        X_test, y_test = X_test.loc[test_valid], y_test.loc[test_valid]
    else:
        imputer = SimpleImputer(strategy=imputer_strategy)
        X_train = pd.DataFrame(imputer.fit_transform(X_train), columns=X.columns, index=X_train.index)
        X_test = pd.DataFrame(imputer.transform(X_test), columns=X.columns, index=X_test.index)

    if use_resampling and y_train.value_counts().min() > 1:
        k_neighbors = min(5, int(y_train.value_counts().min()) - 1)
        smote = SMOTE(random_state=seed, k_neighbors=k_neighbors) if k_neighbors < 5 else SMOTE(random_state=seed)
        resampler = SMOTETomek(random_state=seed, n_jobs=-1, smote=smote)
        X_resampled, y_resampled = resampler.fit_resample(X_train, y_train)
        X_train = pd.DataFrame(X_resampled, columns=X.columns)
        y_train = pd.Series(y_resampled, name=y.name)

    metadata["test_rows"] = int(len(y_test))
    metadata["train_rows_after_resampling"] = int(len(X_train))
    metadata["train_class_distribution"] = {str(k): int(v) for k, v in y_train.value_counts().sort_index().items()}
    metadata["test_class_distribution"] = {str(k): int(v) for k, v in y_test.value_counts().sort_index().items()}
    return X_train, X_test, y_train, y_test, metadata


def prediction_inputs(model, features):
    """Keep the complete estimator matrix and its actual column order.

    A classifier's predict_proba must return a matrix. Only direct callers
    supplying known P(Active) vectors can use the evaluator's vector API.
    """
    if not len(features):
        return [], None, None
    predictions = model.predict(features)
    try:
        predict_proba = getattr(model, "predict_proba", None)
        if predict_proba is None:
            return predictions, None, None
        scores = predict_proba(features)
        order = getattr(model, "classes_", None)
        if scores is not None and np.ndim(scores) != 2:
            scores = np.empty((len(features), 0))
    except Exception:
        # A failed optional prediction is invalid, distinct from no method.
        # Pass a zero-column matrix so point and draw reasons agree.
        scores, order = np.empty((len(features), 0)), None
    return predictions, scores, order


def point_metrics(truth, predictions, scores=None, *, class_order=None, include_curves=False):
    """Retain historical top-level scalar names alongside evaluated support."""
    result = evaluate_binary(truth, predictions, scores, class_order=class_order,
                             include_curves=include_curves)
    result.update(result.pop("metrics"))
    return result


def validated_active_scores(scores, result):
    """Extract only after complete matrix validation, including on one-class truth."""
    if not result["n"] or result["metric_reasons"].get("roc_auc") not in (None, "ONE_CLASS_TRUTH"):
        return None
    values = np.asarray(scores, dtype=float)
    return values[:, 1] if values.ndim == 2 else values


def score_subset(scores, result, positions):
    """Subset aligned rows only. Propagate panel-wide optional score failures."""
    reason = result["metric_reasons"].get("roc_auc")
    if reason == "MISSING_PROBABILITIES":
        return None
    if reason == "INVALID_PROBABILITIES":
        return np.empty((len(positions), 0))
    return np.asarray(scores, dtype=object)[positions]


def _class_report(result):
    """Report class-specific denominators. Averages require all contributing rates."""
    report = {"accuracy": result["accuracy"]}
    reasons = {}
    if result["accuracy"] is None:
        reasons["accuracy"] = result["metric_reasons"]["accuracy"]
    names = ("Inactive", "Active")
    for i, name in enumerate(names):
        actual = result["counts"]["actual"][str(i)]
        predicted = result["counts"]["predicted"][str(i)]
        hits = result["confusion_matrix"][i][i]
        row = report[name] = {"support": actual}
        for key, num, den, reason in (
            ("precision", hits, predicted, "NO_PREDICTED_"),
            ("recall", hits, actual, "NO_ACTUAL_"),
            ("f1-score", 2 * hits, actual + predicted, "NO_ACTUAL_OR_PREDICTED_"),
        ):
            row[key] = num / den if den else None
            if not den:
                reasons[f"{name}.{key}"] = reason + name.upper()
    for average in ("macro avg", "weighted avg"):
        row = report[average] = {"support": result["n"]}
        weights = [1 if average == "macro avg" else report[name]["support"] for name in names]
        for key in ("precision", "recall", "f1-score"):
            terms = [(report[name][key], w) for name, w in zip(names, weights) if w]
            if not terms or any(v is None for v, _ in terms):
                row[key] = None
                reasons[f"{average}.{key}"] = "UNDEFINED_CLASS_METRIC" if terms else "NO_EVALUABLE_ROWS"
            else:
                row[key] = sum(v * w for v, w in terms) / sum(weights)
    return report, reasons


def evaluate_model(model, X_test: pd.DataFrame, y_test: pd.Series) -> dict:
    predictions, scores, order = prediction_inputs(model, X_test)
    result = point_metrics(y_test, predictions, scores, class_order=order, include_curves=True)
    result["classification_report"], result["classification_report_reasons"] = _class_report(result)
    return result


def scalar_row(result):
    """Flat columns shared by CSV exports and their JSON equivalents."""
    (tn, fp), (fn, tp) = result["confusion_matrix"]
    return {
        **{key: result[key] for key in ("policy_version", "status", "n", "eligible", "eligibility_reason")},
        "tn": tn, "fp": fp, "fn": fn, "tp": tp,
        **{key: result[key] for key in METRICS},
        **{key + "_reason": result["metric_reasons"].get(key) for key in METRICS},
    }


def seed_summary(records, key):
    """Keep seed positions and reasons. Statistics are conditional on valid seeds."""
    values = [record[key] for record in records]
    reasons = [record["metric_reasons"][key] if record[key] is None else None for record in records]
    valid = [value for value in values if value is not None]
    return {
        "values": values, "reasons": reasons,
        "attempted": len(records), "valid": len(valid), "invalid": len(records) - len(valid),
        "invalid_reasons": dict(Counter(reason for reason in reasons if reason)),
        "coverage": "NONE" if not valid else "FULL" if len(valid) == len(records) else "PARTIAL",
        "mean": statistics.fmean(valid) if valid else None,
        "mean_reason": None if valid else "NO_VALID_SEEDS",
        "sample_std": statistics.stdev(valid) if len(valid) >= 2 else None,
        "sample_std_reason": None if len(valid) >= 2 else "INSUFFICIENT_VALID_SEEDS",
    }


def model_parameters(model):
    """Represent the missing-value sentinel separately from numeric scores."""
    parameters = dict(model.get_params(deep=False))
    missing = parameters.get("missing")
    if isinstance(missing, (float, np.floating)) and np.isnan(missing):
        parameters["missing"] = {"sentinel": "NaN"}
    return parameters


def run_benchmark(args: argparse.Namespace) -> dict:
    input_path = Path(args.input).resolve()
    output_dir = Path(args.output).resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    frame = load_benchmark_input(input_path)
    descriptor_names = [item.strip() for item in args.descriptors.split(",") if item.strip()]
    models_requested = [item.strip() for item in args.models.split(",") if item.strip()]
    activity_threshold_nm = getattr(args, "activity_threshold_nm", None)
    use_fingerprints = bool(getattr(args, "use_fingerprints", True))
    use_descriptors = bool(getattr(args, "use_descriptors", True))

    X, y, feature_metadata = build_features(
        frame,
        fingerprint_type=args.fingerprint_type,
        fingerprint_radius=args.fingerprint_radius,
        fingerprint_bits=args.fingerprint_bits,
        descriptor_names=descriptor_names,
        one_hot_column=args.one_hot_column,
        split_test_size=args.test_size,
        split_seed=args.seed,
        split_strategy=args.split_strategy,
        activity_threshold_nm=activity_threshold_nm,
        use_fingerprints=use_fingerprints,
        use_descriptors=use_descriptors,
    )
    X_train, X_test, y_train, y_test, split_metadata = prepare_split(
        X,
        y,
        test_size=args.test_size,
        seed=args.seed,
        split_strategy=args.split_strategy,
        imputer_strategy=args.imputer_strategy,
        use_resampling=args.resampling,
    )

    registry = get_models()
    unknown = sorted(set(models_requested) - set(registry))
    if unknown:
        raise ValueError(f"Unknown or unavailable model(s): {unknown}")

    results = {}
    for model_name in models_requested:
        model = registry[model_name]
        model.fit(X_train, y_train)
        results[model_name] = evaluate_model(model, X_test, y_test)
        results[model_name]["parameters"] = model_parameters(model)
        if args.save_models:
            joblib.dump(model, output_dir / f"model_{model_name}.pkl")

    majority_class = int(y_train.value_counts().sort_values(ascending=False).index[0])
    majority_predictions = np.full(len(y_test), majority_class, dtype=int)
    majority = point_metrics(y_test, majority_predictions)
    majority.update({
        "class": majority_class,
        "train_active_fraction": float(np.mean(y_train.to_numpy() == 1)),
        "test_active_fraction": majority["prevalence"],
        "no_skill_pr_auc": majority["prevalence"],
    })
    if majority["prevalence"] is None:
        for key in ("test_active_fraction", "no_skill_pr_auc"):
            majority["metric_reasons"][key] = majority["metric_reasons"]["prevalence"]
    baselines = {"majority_class": majority}

    manifest = {
        "created_at": datetime.now(timezone.utc).isoformat(),
        "input": {
            "path": portable_project_path(input_path),
            "sha256": sha256_file(input_path),
            "rows_read": int(len(frame)),
        },
        "configuration": {
            "models": models_requested,
            "fingerprint_type": args.fingerprint_type,
            "fingerprint_radius": args.fingerprint_radius,
            "fingerprint_bits": args.fingerprint_bits,
            "descriptors": descriptor_names,
            "one_hot_column": args.one_hot_column,
            "test_size": args.test_size,
            "seed": args.seed,
            "split_strategy": args.split_strategy,
            "imputer_strategy": args.imputer_strategy,
            "resampling": args.resampling,
            "activity_threshold_nm": feature_metadata["data_audit"]["activity_threshold_nm"],
            "use_fingerprints": use_fingerprints,
            "use_descriptors": use_descriptors,
        },
        "feature_metadata": feature_metadata,
        "split_metadata": split_metadata,
        "baselines": baselines,
        "software": {
            "python": platform.python_version(),
            "platform": platform.platform(),
            "numpy": np.__version__,
            "pandas": pd.__version__,
            "scikit_learn": sklearn.__version__,
            "rdkit": rdBase.rdkitVersion,
        },
    }
    if "activity_thresholds_nm" in feature_metadata["data_audit"]:
        manifest["configuration"]["activity_thresholds_nm"] = feature_metadata["data_audit"]["activity_thresholds_nm"]
    manifest_text = json.dumps(manifest, allow_nan=False, indent=2, sort_keys=True)
    results_text = json.dumps(results, allow_nan=False, indent=2, sort_keys=True)
    (output_dir / "manifest.json").write_text(manifest_text, encoding="utf-8")
    (output_dir / "results.json").write_text(results_text, encoding="utf-8")
    return {"manifest": manifest, "results": results}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, help="Activity or class-labelled CSV, or a saved workspace dataset JSON")
    parser.add_argument("--output", required=True, help="Directory for manifest, results, and optional models")
    parser.add_argument("--models", default=",".join(DEFAULT_MODELS))
    parser.add_argument("--fingerprint-type", default="Morgan", choices=["Morgan", "RDKit", "Topological"])
    parser.add_argument("--fingerprint-radius", type=int, default=3)
    parser.add_argument("--fingerprint-bits", type=int, default=2048)
    parser.add_argument("--descriptors", default=",".join(DEFAULT_DESCRIPTOR_NAMES))
    parser.add_argument("--one-hot-column", default=None)
    parser.add_argument("--test-size", type=float, default=0.2)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--split-strategy", choices=["random", "scaffold"], default="random")
    parser.add_argument("--imputer-strategy", choices=["mean", "median", "most_frequent", "constant", "drop"], default="mean")
    parser.add_argument("--activity-threshold-nm", type=float, help="Override the saved activity cutoff in nM")
    parser.add_argument("--no-fingerprints", dest="use_fingerprints", action="store_false")
    parser.add_argument("--no-descriptors", dest="use_descriptors", action="store_false")
    parser.set_defaults(use_fingerprints=True, use_descriptors=True)
    parser.add_argument("--resampling", action="store_true")
    parser.add_argument("--save-models", action="store_true")
    return parser.parse_args()


if __name__ == "__main__":
    cli_args = parse_args()
    payload = run_benchmark(cli_args)
    print(json.dumps({"output": str(Path(cli_args.output).resolve()), "models": list(payload["results"])}, allow_nan=False, indent=2))
