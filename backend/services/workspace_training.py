"""Deterministic scaffold-disjoint QSAR training for workspace datasets."""

from __future__ import annotations

import base64
import binascii
import hashlib
import json
import uuid
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Mapping

import joblib
import numpy as np
from rdkit import Chem, DataStructs, rdBase
from rdkit.Chem import AllChem
from rdkit.Chem.Scaffolds import MurckoScaffold
from sklearn.ensemble import ExtraTreesClassifier, ExtraTreesRegressor, HistGradientBoostingClassifier, HistGradientBoostingRegressor, RandomForestClassifier, RandomForestRegressor
from sklearn.linear_model import LinearRegression, LogisticRegression
from sklearn.metrics import accuracy_score, balanced_accuracy_score, f1_score, matthews_corrcoef, mean_absolute_error, mean_squared_error, precision_score, r2_score, recall_score, average_precision_score, roc_auc_score
from sklearn.model_selection import GroupShuffleSplit, train_test_split
from sklearn.pipeline import Pipeline
from scipy import sparse
from sklearn.preprocessing import StandardScaler
from sklearn.neural_network import MLPClassifier, MLPRegressor
from sklearn.svm import SVC, SVR

from .applicability_domain import AD_STATUS_BORDERLINE, AD_STATUS_OUT_OF_DOMAIN, similarity_status

try:
    import xgboost as xgb
except ImportError:  # pragma: no cover - deployment capability dependent
    xgb = None

MODEL_NAMES = {"linear_regression", "logistic_regression", "random_forest", "extra_trees", "hist_gradient_boosting", "support_vector_machine", "neural_network"} | ({"xgboost"} if xgb is not None else set())
DESCRIPTOR_NAMES = ["NumAtoms", "AtomicNumberSum", "NumHeavyAtoms", "NumBonds", "NumRings"]
FINGERPRINT_RADIUS = 3
FINGERPRINT_BITS = 2048
FEATURE_SCHEMA = {"fingerprint": {"radius": FINGERPRINT_RADIUS, "bits": FINGERPRINT_BITS}, "descriptor_names": DESCRIPTOR_NAMES}
CURATION_POLICY = "qsarify-parent-v1"
# The existing worker forwards feature_schema to the feature builder.
WORKER_PARENT_POLICY_KEY = "prepared_parent_policy"
FITTED_REFERENCE_VERSION = "workspace-fitted-reference-v2"
SCAFFOLD_SPLIT_VERSION = "workspace-scaffold-split-v1"
ACYCLIC_GROUP = "__acyclic__"
TEST_GROUP_FRACTION = 0.2
REFERENCE_FEATURE_LAYOUT = {
    "blocks": ["morgan_bits", "target_one_hot_if_pooled", "descriptors"],
    "fingerprint_encoding": "base64-rdkit-binary-text",
    "fingerprint_chirality": False,
}


def verified_workspace_scaffold(molecule: Chem.Mol, parent: str, supplied: Any = None) -> str:
    """Derive the split group from the curated molecule and check any supplied key."""
    try:
        scaffold = MurckoScaffold.MurckoScaffoldSmiles(mol=molecule)
        if not isinstance(scaffold, str) or (not scaffold and molecule.GetRingInfo().NumRings()):
            raise ValueError("Missing scaffold for a ring system or invalid RDKit result")
    except Exception as exc:
        raise ValueError(f"Could not derive a Bemis–Murcko scaffold for curated parent {parent!r}") from exc
    scaffold = scaffold or ACYCLIC_GROUP
    if supplied not in (None, "") and supplied != scaffold:
        raise ValueError(f"Scaffold mismatch for curated parent {parent!r}: expected {scaffold!r}, got {supplied!r}")
    return scaffold


def _source_smiles(row: Mapping[str, Any]) -> Any:
    # Match the source precedence in activity and structural curation.
    return row.get("original_smiles") or row.get("smiles") or row.get("canonical_smiles") or row.get("curated_smiles")


def validate_workspace_source_scaffolds(records: list[Mapping[str, Any]]) -> None:
    """Check source keys before duplicate reconciliation can discard a row's key."""
    from .curation import curate_smiles

    for index, row in enumerate(records, start=1):
        supplied = row.get("scaffold")
        if supplied in (None, ""):
            continue
        parent = curate_smiles(_source_smiles(row))
        if parent is not None:
            try:
                verified_workspace_scaffold(Chem.MolFromSmiles(parent), parent, supplied)
            except ValueError as exc:
                raise ValueError(f"Record {index}: {exc}") from exc


def _features(
    records: list[Mapping[str, Any]], *, pooled: bool, task_type: str,
    eligible_rows: list[Mapping[str, Any]] | None = None,
) -> tuple[np.ndarray, list[Any], np.ndarray, np.ndarray, list[str]]:
    from .curation import ALLOWED_ATOMIC_NUMBERS, curate_smiles

    rows: list[np.ndarray] = []
    labels: list[Any] = []
    scaffolds: list[str] = []
    targets: list[str] = []
    target_vocabulary = sorted({str(row.get("target_identity") or row.get("target_key") or "") for row in records if pooled})
    for record_index, row in enumerate(records):
        # Durable jobs already curate these rows before reconciliation and fitting.
        parent = row["curated_smiles"] if "curated_smiles" in row else curate_smiles(_source_smiles(row))
        mol = Chem.MolFromSmiles(parent) if isinstance(parent, str) and parent.strip() else None
        if mol is None or mol.GetNumAtoms() == 0:
            continue
        if len(Chem.GetMolFrags(mol)) != 1 or any(
            atom.GetAtomicNum() not in ALLOWED_ATOMIC_NUMBERS for atom in mol.GetAtoms()
        ):
            continue
        scaffold = verified_workspace_scaffold(mol, parent, row.get("scaffold"))
        if task_type == "regression":
            response = row.get("pIC50")
            if isinstance(response, bool):
                continue
            try:
                label = float(response)
            except (TypeError, ValueError, OverflowError):
                continue
            if not np.isfinite(label):
                continue
        elif row.get("bioactivity_class") in {"Active", "Inactive"}:
            label = 1 if row["bioactivity_class"] == "Active" else 0
        else:
            label = None
        if label is None:
            continue
        fp = AllChem.GetMorganFingerprintAsBitVect(mol, radius=FINGERPRINT_RADIUS, nBits=FINGERPRINT_BITS)
        descriptor_values = [float(mol.GetNumAtoms()), float(sum(atom.GetAtomicNum() for atom in mol.GetAtoms())), float(mol.GetNumHeavyAtoms()), float(mol.GetNumBonds()), float(mol.GetRingInfo().NumRings())]
        one_hot = [1.0 if str(row.get("target_identity") or row.get("target_key") or "") == target else 0.0 for target in target_vocabulary] if pooled else []
        fingerprint_values = np.asarray(fp, dtype=np.float32)
        remaining_values = np.asarray(one_hot + descriptor_values, dtype=np.float32)
        rows.append(np.concatenate((fingerprint_values, remaining_values)))
        labels.append(label)
        if eligible_rows is not None:
            eligible_rows.append({
                "record_index": record_index, "curated_smiles": parent,
                "workspace_target_id": row.get("workspace_target_id"),
            })
        scaffolds.append(scaffold)
        targets.append(str(row.get("target_identity") or row.get("target_key") or ""))
    if not rows:
        raise ValueError("No valid prepared records remain for training")
    return np.asarray(rows, dtype=np.float32), labels, np.asarray(scaffolds), np.asarray(targets), target_vocabulary


def _fitted_reference_rows(
    X: np.ndarray, labels: list[Any], groups: np.ndarray, targets: np.ndarray,
    eligible_rows: list[Mapping[str, Any]], train_idx: np.ndarray,
) -> list[dict[str, Any]]:
    fingerprint_bytes = np.packbits(X[train_idx, :FINGERPRINT_BITS].astype(np.uint8), axis=1, bitorder="little")
    occurrences: Counter[str] = Counter()
    references = []
    for index, packed in zip(train_idx, fingerprint_bytes, strict=True):
        source = eligible_rows[index]
        parent = source["curated_smiles"]
        target = str(targets[index])
        scaffold = str(groups[index])
        identity = [target, source["workspace_target_id"], parent, labels[index], scaffold]
        digest = hashlib.sha256(json.dumps(identity, separators=(",", ":")).encode("utf-8")).hexdigest()
        occurrences[digest] += 1
        references.append({
            "row_id": f"{digest}:{occurrences[digest]}",
            "record_index": source["record_index"],
            "curated_smiles": parent,
            "target_identity": target,
            "workspace_target_id": source["workspace_target_id"],
            "scaffold": scaffold,
            "fingerprint": base64.b64encode(packed.tobytes()).decode("ascii"),
            "descriptors": X[index, -len(DESCRIPTOR_NAMES):].tolist(),
        })
    return references


def _split_assignments(
    eligible_rows: list[Mapping[str, Any]], group_numbers: np.ndarray, test_idx: np.ndarray, fitted_idx: np.ndarray,
) -> list[dict[str, Any]]:
    """Keep evaluation chemistry out of the ledger. Join by zero-based training input index."""
    partitions = ["internal_validation"] * len(eligible_rows)
    for index in test_idx:
        partitions[index] = "test"
    for index in fitted_idx:
        partitions[index] = "fitted"
    return [
        {"record_index": row["record_index"], "scaffold_group": int(group), "partition": partition}
        for row, group, partition in zip(eligible_rows, group_numbers, partitions, strict=True)
    ]


class WorkspaceReferenceUnavailable(ValueError):
    """The selected artifact has no compatible fitted-reference manifest."""


@dataclass
class WorkspaceFittedReferences:
    fingerprints: list[DataStructs.ExplicitBitVect]
    target_counts: dict[str, int]
    pooled: bool

    @property
    def scope(self) -> str:
        return "pooled" if self.pooled else "target_specific"

    def resolve_target(self, target_identity: str | None) -> str:
        if target_identity is None:
            if self.pooled:
                raise ValueError("target_identity is required for pooled prediction")
            return next(iter(self.target_counts))
        if target_identity not in self.target_counts:
            raise ValueError(f"Unknown target identity '{target_identity}' for this Workspace model")
        return target_identity

    def assess(self, smiles: str, target_identity: str) -> dict[str, Any]:
        molecule = Chem.MolFromSmiles(smiles)
        query = AllChem.GetMorganFingerprintAsBitVect(molecule, radius=FINGERPRINT_RADIUS, nBits=FINGERPRINT_BITS)
        # The previous prediction scorer defined an empty union as zero.
        maximum = max(DataStructs.BulkTanimotoSimilarity(query, self.fingerprints)) if query.GetNumOnBits() else 0.0
        return {
            "max_similarity": maximum,
            "status": similarity_status(maximum),
            "reference_scope": self.scope,
            "reference_count": len(self.fingerprints),
            "fitted_target_count": self.target_counts[target_identity],
        }


def load_workspace_fitted_references(path: Path, artifact: Mapping[str, Any]) -> WorkspaceFittedReferences:
    """Read the owner-scoped sidecar and verify its registration before scoring."""
    missing = "Fitted applicability-domain references are unavailable. Retrain and redeploy this Workspace model to migrate it."
    incompatible = "Fitted applicability-domain references are incompatible. Restore the registered manifest or retrain and redeploy this Workspace model."
    registered = artifact.get("manifest")
    if not isinstance(registered, Mapping) or "fitted_reference" not in registered:
        raise WorkspaceReferenceUnavailable(missing)
    sidecar = path.with_suffix(path.suffix + ".manifest.json")
    try:
        if sidecar.is_symlink():
            raise WorkspaceReferenceUnavailable(incompatible)
        contents = sidecar.read_bytes()
    except OSError as exc:
        raise WorkspaceReferenceUnavailable(missing) from exc
    if hashlib.sha256(contents).hexdigest() != registered.get("manifest_sha256"):
        raise WorkspaceReferenceUnavailable(incompatible)
    try:
        manifest = json.loads(contents)
        summary = manifest["fitted_reference"]
        rows = manifest["fitted_reference_rows"]
        vocabulary = artifact["target_vocabulary"]
        model_card = artifact.get("model_card") or {}
        pooled = artifact["architecture"] == "pooled_multitarget"
        # The released v2 sidecars had implicit parent curation on the durable
        # training path. Accept those unchanged when both copies omit the tag.
        policy_declared = "curation_policy" in manifest or "curation_policy" in registered
        if policy_declared and (
            manifest.get("curation_policy") != CURATION_POLICY
            or registered.get("curation_policy") != CURATION_POLICY
        ):
            raise WorkspaceReferenceUnavailable(
                "Workspace chemical curation policy is incompatible. Retrain and redeploy this Workspace model."
            )
        if (
            manifest["schema_version"] != "workspace-model-v2"
            or manifest["model_file"] != path.name
            or not artifact.get("checksum_sha256")
            or manifest["model_sha256"] != artifact["checksum_sha256"]
            or manifest["architecture"] != artifact["architecture"]
            or manifest["task_type"] != artifact["task_type"]
            or manifest["model_family"] != artifact["model_family"]
            or manifest["target_vocabulary"] != vocabulary
            or manifest["feature_schema"] != FEATURE_SCHEMA
            or model_card.get("feature_schema") != FEATURE_SCHEMA
            or summary != registered["fitted_reference"]
            or summary["schema_version"] != FITTED_REFERENCE_VERSION
            or summary["feature_layout"] != REFERENCE_FEATURE_LAYOUT
            or summary["membership"] != "parameter_optimization"
            or type(summary["internal_validation_records"]) is not int
            or summary["internal_validation_records"] < 0
            or summary["outer_training_records"] != manifest["training_records"] + summary["internal_validation_records"]
            or not isinstance(rows, list)
            or not rows
            or len(rows) != manifest["training_records"]
        ):
            raise WorkspaceReferenceUnavailable(incompatible)
        target_counts = dict.fromkeys(vocabulary, 0)
        row_ids = set()
        fingerprints = []
        for row in rows:
            if any(not isinstance(row[key], str) or not row[key] for key in ("row_id", "curated_smiles", "target_identity", "scaffold")):
                raise WorkspaceReferenceUnavailable(incompatible)
            descriptors = row["descriptors"]
            packed = base64.b64decode(row["fingerprint"], validate=True)
            if (
                row["row_id"] in row_ids
                or len(packed) != FINGERPRINT_BITS // 8
                or not isinstance(descriptors, list)
                or len(descriptors) != len(DESCRIPTOR_NAMES)
                or not all(isinstance(value, (int, float)) and np.isfinite(value) for value in descriptors)
                or (pooled and row["target_identity"] not in target_counts)
            ):
                raise WorkspaceReferenceUnavailable(incompatible)
            row_ids.add(row["row_id"])
            target = row["target_identity"]
            target_counts[target] = target_counts.get(target, 0) + 1
            fingerprints.append(DataStructs.CreateFromBinaryText(packed))
        if target_counts != summary["target_counts"] or (not pooled and len(target_counts) != 1):
            raise WorkspaceReferenceUnavailable(incompatible)
    except WorkspaceReferenceUnavailable:
        raise
    except (AttributeError, KeyError, TypeError, ValueError, OverflowError, binascii.Error) as exc:
        raise WorkspaceReferenceUnavailable(incompatible) from exc
    return WorkspaceFittedReferences(fingerprints, target_counts, pooled)


def build_workspace_prediction_features(
    smiles_list: list[str],
    *,
    pooled: bool,
    target_identity: str | None,
    target_vocabulary: list[str],
    feature_schema: Mapping[str, Any] | None = None,
) -> tuple[np.ndarray, list[dict[str, Any]]]:
    """Build the exact feature layout used by workspace training.

    Raw inputs are curated here. The isolated worker receives prepared parents
    through its private feature-schema marker and only parses them.
    The returned errors are per-input and deliberately preserve input order so
    bulk prediction can report invalid structures without shifting rows. The
    feature schema is checked instead of silently padding/truncating a model's
    inputs, which prevents an apparently successful but scientifically invalid
    deployment.
    """

    schema = feature_schema or {}
    fingerprint = schema.get("fingerprint") if isinstance(schema, Mapping) else None
    radius = int((fingerprint or {}).get("radius", FINGERPRINT_RADIUS)) if isinstance(fingerprint, Mapping) else FINGERPRINT_RADIUS
    bits = int((fingerprint or {}).get("bits", FINGERPRINT_BITS)) if isinstance(fingerprint, Mapping) else FINGERPRINT_BITS
    descriptor_names = list(schema.get("descriptor_names") or DESCRIPTOR_NAMES) if isinstance(schema, Mapping) else list(DESCRIPTOR_NAMES)
    if radius != FINGERPRINT_RADIUS or bits != FINGERPRINT_BITS or descriptor_names != DESCRIPTOR_NAMES:
        raise ValueError("Unsupported workspace artifact feature schema")
    vocabulary = [str(value) for value in target_vocabulary if str(value)]
    if pooled and not vocabulary:
        raise ValueError("Pooled deployment has no frozen target vocabulary")
    if pooled and not target_identity:
        raise ValueError("target_identity is required for pooled prediction")
    if pooled and str(target_identity) not in vocabulary:
        raise ValueError(f"Unknown target identity '{target_identity}' for this pooled model")

    prepared_policy = schema.get(WORKER_PARENT_POLICY_KEY)
    if prepared_policy != CURATION_POLICY:
        if WORKER_PARENT_POLICY_KEY in schema:
            raise ValueError("Unsupported workspace parent curation policy")
        # Raw callers use the training policy. The four-file worker only takes
        # the prepared path, so it never needs curation.py.
        from .curation import curate_smiles_with_error

    rows: list[list[float]] = []
    errors: list[dict[str, Any]] = []
    for index, smiles in enumerate(smiles_list):
        parent, error = (smiles, None) if prepared_policy == CURATION_POLICY else curate_smiles_with_error(smiles)
        molecule = Chem.MolFromSmiles(parent) if isinstance(parent, str) and parent.strip() else None
        if molecule is None or molecule.GetNumAtoms() == 0:
            errors.append({"index": index, "error": error or "Invalid SMILES string"})
            continue
        fp = AllChem.GetMorganFingerprintAsBitVect(molecule, radius=radius, nBits=bits)
        descriptor_values = [
            float(molecule.GetNumAtoms()),
            float(sum(atom.GetAtomicNum() for atom in molecule.GetAtoms())),
            float(molecule.GetNumHeavyAtoms()),
            float(molecule.GetNumBonds()),
            float(molecule.GetRingInfo().NumRings()),
        ]
        one_hot = [1.0 if str(target_identity) == target else 0.0 for target in vocabulary] if pooled else []
        rows.append([float(bit) for bit in fp] + one_hot + descriptor_values)
    if not rows:
        return np.empty((0, bits + (len(vocabulary) if pooled else 0) + len(descriptor_names))), errors
    return np.asarray(rows, dtype=np.float32), errors


def _models(task_type: str) -> dict[str, Any]:
    if task_type == "classification":
        models = {
            "logistic_regression": Pipeline([("scale", StandardScaler()), ("model", LogisticRegression(max_iter=1000, class_weight="balanced", random_state=13))]),
            "random_forest": RandomForestClassifier(n_estimators=200, random_state=13, n_jobs=-1, class_weight="balanced"),
            "extra_trees": ExtraTreesClassifier(n_estimators=200, random_state=13, n_jobs=-1, class_weight="balanced"),
            "hist_gradient_boosting": HistGradientBoostingClassifier(max_iter=150, random_state=13),
            "support_vector_machine": SVC(probability=True, class_weight="balanced", random_state=13),
            "neural_network": MLPClassifier(hidden_layer_sizes=(64,), max_iter=400, early_stopping=True, random_state=13),
        }
        if xgb is not None:
            models["xgboost"] = xgb.XGBClassifier(n_estimators=200, max_depth=4, learning_rate=0.05, subsample=0.8, colsample_bytree=0.8, eval_metric="logloss", random_state=13, n_jobs=-1)
        return models
    models = {
        "linear_regression": Pipeline([("scale", StandardScaler(with_mean=False)), ("model", LinearRegression())]),
        "random_forest": RandomForestRegressor(n_estimators=200, random_state=13, n_jobs=-1),
        "extra_trees": ExtraTreesRegressor(n_estimators=200, random_state=13, n_jobs=-1),
        "hist_gradient_boosting": HistGradientBoostingRegressor(max_iter=150, random_state=13),
        "support_vector_machine": SVR(C=1.0, epsilon=0.1),
        "neural_network": MLPRegressor(hidden_layer_sizes=(64,), max_iter=400, early_stopping=True, random_state=13),
    }
    if xgb is not None:
        models["xgboost"] = xgb.XGBRegressor(n_estimators=200, max_depth=4, learning_rate=0.05, subsample=0.8, colsample_bytree=0.8, objective="reg:squarederror", random_state=13, n_jobs=-1)
    return models


def _fit_candidate(estimator, features, labels, train_idx):
    """Fit normally and recover the ordered rows used for parameter updates."""
    positions = np.arange(len(train_idx))
    if isinstance(estimator, (MLPClassifier, MLPRegressor)) and (
        estimator.early_stopping and estimator.solver in {"adam", "sgd"}
    ):
        fit_stochastic = estimator._fit_stochastic
        optimization_positions = None

        def fit_with_membership(X, y, *args, **kwargs):
            nonlocal optimization_positions
            # sklearn splits after weight initialization has advanced this RNG.
            split_rng = np.random.RandomState()
            split_rng.set_state(estimator._random_state.get_state())
            stratify = y if isinstance(estimator, MLPClassifier) and y.shape[1] == 1 else None
            optimization_positions, _ = train_test_split(
                positions, test_size=estimator.validation_fraction,
                random_state=split_rng, stratify=stratify,
            )
            return fit_stochastic(X, y, *args, **kwargs)

        estimator._fit_stochastic = fit_with_membership
        try:
            estimator.fit(features, labels)
        finally:
            del estimator._fit_stochastic
        if optimization_positions is None:
            raise RuntimeError("Unable to identify neural network optimization rows")
        return np.asarray(train_idx)[optimization_positions]

    estimator.fit(features, labels)
    if isinstance(estimator, (HistGradientBoostingClassifier, HistGradientBoostingRegressor)) and (
        estimator.do_early_stopping_ and estimator.validation_fraction is not None
    ):
        # Histogram boosting retains the seed used for its internal split.
        optimization_positions, _ = train_test_split(
            positions, test_size=estimator.validation_fraction,
            random_state=estimator._random_seed,
            stratify=labels if isinstance(estimator, HistGradientBoostingClassifier) else None,
        )
        return np.asarray(train_idx)[optimization_positions]
    return train_idx


def train_workspace_dataset(records: list[Mapping[str, Any]], *, task_type: str, architecture: str, model_names: list[str], workspace_id: str, artifact_root: str, owner_id: str | None = None) -> dict[str, Any]:
    if task_type not in {"classification", "regression"}:
        raise ValueError("task_type must be classification or regression")
    if architecture not in {"separate_models", "pooled_multitarget"}:
        raise ValueError("Training requires a confirmed separate or pooled architecture")
    if not model_names or any(name not in MODEL_NAMES for name in model_names):
        raise ValueError("Unsupported model family")
    pooled = architecture == "pooled_multitarget"
    eligible_rows: list[Mapping[str, Any]] = []
    X, labels, groups, targets, target_vocabulary = _features(
        records, pooled=pooled, task_type=task_type, eligible_rows=eligible_rows,
    )
    y = np.asarray(labels, dtype=float if task_type == "regression" else int)
    unique_groups, group_numbers = np.unique(groups, return_inverse=True)
    if len(unique_groups) < 2:
        reason = "All acyclic parents share one group." if unique_groups[0] == ACYCLIC_GROUP else "Only one scaffold remains."
        raise ValueError(f"At least two scaffold groups are required for scaffold-disjoint training. {reason}")
    train_idx = test_idx = None
    for seed in (13, 42, 77):
        splitter = GroupShuffleSplit(n_splits=1, test_size=TEST_GROUP_FRACTION, random_state=seed)
        candidate_train, candidate_test = next(splitter.split(X, y, groups=groups))
        if task_type != "classification" or (len(np.unique(y[candidate_train])) >= 2 and len(np.unique(y[candidate_test])) >= 2):
            train_idx, test_idx = candidate_train, candidate_test
            break
    if train_idx is None or test_idx is None:
        raise ValueError("No scaffold-disjoint split contains both classes in both partitions "
                         "for the attempted seeds (13, 42, 77)")
    training_targets = set(targets[train_idx])
    if "" in training_targets or (not pooled and len(training_targets) != 1):
        raise ValueError("Fitted Workspace rows must identify their target and separate models require exactly one target")
    query_fingerprints = [
        DataStructs.CreateFromBinaryText(row.tobytes())
        for row in np.packbits(X[test_idx, :FINGERPRINT_BITS].astype(np.uint8), axis=1, bitorder="little")
    ]
    owner_folder = f"user_{uuid.UUID(owner_id)}" if owner_id else "legacy_workspace"
    artifact_dir = Path(artifact_root) / owner_folder / "trained-models" / f"study_{uuid.UUID(workspace_id)}"
    artifact_dir.mkdir(parents=True, exist_ok=True)
    # Keep the existing ledger code and API field names. This partition is
    # reused for selection, including when a run requests only one family.
    criterion = "mcc" if task_type == "classification" else "r2"
    split = {
        "schema_version": SCAFFOLD_SPLIT_VERSION,
        "method": "GroupShuffleSplit",
        "grouping": "RDKit Bemis-Murcko",
        "seed": seed,
    }
    selection = {
        "role": "exploratory_model_selection",
        "criterion": criterion,
        "direction": "maximize",
        "tie_break": "first_requested",
        "independent_evaluation": False,
        "limitation": (
            "These comparison scores guide model selection and cannot independently estimate "
            "the selected model's performance. Ranking does not approve or deploy a model."
        ),
        "partition": {
            "code": "test",
            **split,
            "comparison_records": len(test_idx),
        },
    }
    unavailable = None
    if criterion == "r2":
        if len(test_idx) < 2:
            unavailable = "R² requires at least two comparison responses."
        elif np.all(y[test_idx] == y[test_idx][0]):
            unavailable = "R² is undefined for constant comparison responses."
    results: dict[str, Any] = {}
    for name in dict.fromkeys(model_names):
        estimator = _models(task_type).get(name)
        if estimator is None:
            continue
        train_features = X[train_idx]
        test_features = X[test_idx]
        if name == "linear_regression":
            train_features = sparse.csr_matrix(train_features, dtype=np.float32)
            test_features = sparse.csr_matrix(test_features, dtype=np.float32)
        fitted_idx = _fit_candidate(estimator, train_features, y[train_idx], train_idx)
        fitted_counts = Counter(str(target) for target in targets[fitted_idx])
        fitted_counts = {target: fitted_counts[target] for target in target_vocabulary} if pooled else dict(fitted_counts)
        validation_count = len(train_idx) - len(fitted_idx)
        reference_rows = _fitted_reference_rows(X, labels, groups, targets, eligible_rows, fitted_idx)
        reference_summary = {
            "schema_version": FITTED_REFERENCE_VERSION,
            "feature_layout": REFERENCE_FEATURE_LAYOUT,
            "split_seed": seed,
            "membership": "parameter_optimization",
            "outer_training_records": len(train_idx),
            "internal_validation_records": validation_count,
            "target_counts": fitted_counts,
        }
        fitted_fingerprints = [
            DataStructs.CreateFromBinaryText(base64.b64decode(row["fingerprint"])) for row in reference_rows
        ]
        similarities = [max(DataStructs.BulkTanimotoSimilarity(query, fitted_fingerprints)) for query in query_fingerprints]
        domain_counts = Counter(map(similarity_status, similarities))
        prediction = estimator.predict(test_features)
        metrics: dict[str, float | None]
        if task_type == "classification":
            probabilities = estimator.predict_proba(X[test_idx])[:, 1] if hasattr(estimator, "predict_proba") else None
            metrics = {
                "accuracy": float(accuracy_score(y[test_idx], prediction)),
                "balanced_accuracy": float(balanced_accuracy_score(y[test_idx], prediction)),
                "precision": float(precision_score(y[test_idx], prediction, zero_division=0)),
                "recall": float(recall_score(y[test_idx], prediction, zero_division=0)),
                "f1": float(f1_score(y[test_idx], prediction, zero_division=0)),
                "mcc": float(matthews_corrcoef(y[test_idx], prediction)),
                "roc_auc": float(roc_auc_score(y[test_idx], probabilities)) if probabilities is not None else 0.0,
                "pr_auc": float(average_precision_score(y[test_idx], probabilities)) if probabilities is not None else 0.0,
            }
        else:
            metrics = {
                "rmse": float(np.sqrt(mean_squared_error(y[test_idx], prediction))),
                "mae": float(mean_absolute_error(y[test_idx], prediction)),
                "r2": None if unavailable else float(r2_score(y[test_idx], prediction)),
            }
        selection_score = metrics[criterion]
        reason = unavailable
        if selection_score is not None and not np.isfinite(selection_score):
            selection_score = metrics[criterion] = None
            reason = "The selection criterion produced a nonfinite value."
        candidate_selection = {**selection, "unavailable_reason": reason}
        artifact_name = f"{name}-{task_type}-{uuid.uuid4().hex}.joblib"
        artifact_path = artifact_dir / artifact_name
        joblib.dump(estimator, artifact_path)
        checksum = hashlib.sha256(artifact_path.read_bytes()).hexdigest()
        manifest = {
            "schema_version": "workspace-model-v2",
            "curation_policy": CURATION_POLICY,
            "artifact_format": "joblib",
            "model_file": artifact_name,
            "model_sha256": checksum,
            "model_size_bytes": artifact_path.stat().st_size,
            "task_type": task_type,
            "architecture": architecture,
            "model_family": name,
            "selection": candidate_selection,
            "feature_schema": FEATURE_SCHEMA,
            "target_vocabulary": target_vocabulary,
            "training_records": len(fitted_idx),
            "test_records": int(len(test_idx)),
            "scaffold_count": len(unique_groups),
            "scaffold_split": {
                **split,
                "rdkit_version": rdBase.rdkitVersion,
                "acyclic_group": ACYCLIC_GROUP,
                "group_encoding": "zero-based index in sorted unique scaffold keys",
                "record_index": "zero-based position in training input before feature exclusions",
                "test_group_fraction": TEST_GROUP_FRACTION,
            },
            "fitted_reference": reference_summary,
        }
        manifest_path = artifact_path.with_suffix(artifact_path.suffix + ".manifest.json")
        temporary_manifest = manifest_path.with_suffix(manifest_path.suffix + ".tmp")
        sidecar = {
            **manifest,
            "fitted_reference_rows": reference_rows,
            "split_assignments": _split_assignments(eligible_rows, group_numbers, test_idx, fitted_idx),
        }
        manifest_bytes = (json.dumps(sidecar, separators=(",", ":"), sort_keys=True) + "\n").encode("utf-8")
        temporary_manifest.write_bytes(manifest_bytes)
        temporary_manifest.replace(manifest_path)
        results[name] = {
            "metrics": metrics,
            "selection": candidate_selection,
            "selection_score": selection_score,
            "artifact_path": str(artifact_path),
            "artifact_sha256": checksum,
            "artifact_size_bytes": artifact_path.stat().st_size,
            "manifest_path": str(manifest_path),
            "manifest": {**manifest, "manifest_sha256": hashlib.sha256(manifest_bytes).hexdigest()},
            "ad": {
                "test_compounds": len(similarities),
                "mean_max_similarity": float(np.mean(similarities)),
                "out_of_domain_fraction": domain_counts[AD_STATUS_OUT_OF_DOMAIN] / len(similarities),
                "borderline_fraction": domain_counts[AD_STATUS_BORDERLINE] / len(similarities),
                "reference_scope": "pooled" if pooled else "target_specific",
                "fitted_target_counts": fitted_counts,
            },
        }
    if not results:
        raise ValueError("No model candidates were trained")
    scores = {name: item["selection_score"] for name, item in results.items() if item["selection_score"] is not None}
    top_score = max(scores.values(), default=None)
    leaders = [name for name, score in scores.items() if score == top_score]
    return {
        "task_type": task_type, "architecture": architecture, "target_vocabulary": target_vocabulary,
        "train_records": len(train_idx), "test_records": len(test_idx), "scaffold_count": len(unique_groups),
        "candidates": results, "best_model": leaders[0] if leaders else None, "feature_schema": FEATURE_SCHEMA,
        "selection": {
            **selection,
            "tied_best_models": leaders if len(leaders) > 1 else [],
            "unavailable_reason": None if scores else unavailable or "No candidate has a finite selection score.",
        },
    }
