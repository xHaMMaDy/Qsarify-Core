"""Validated ModelBench choices and portable training-only preprocessing."""
from math import ceil

from imblearn.combine import SMOTETomek
from imblearn.over_sampling import SMOTE
from imblearn.pipeline import Pipeline as ImbalancedPipeline
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.model_selection import StratifiedKFold, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import FunctionTransformer, OneHotEncoder

CV_FOLDS = 3
DEFAULTS = {"missing_strategy": "mean", "use_resampling": False}
DEFAULT_DESCRIPTORS = ["MolWt", "MolLogP", "NumHDonors", "NumHAcceptors", "TPSA"]


def _feature_config(params, block, default=False):
    """Return the switch and explicit options, including options without a switch."""
    switch = params.get("use_" + block, default)
    options = params.get(block, {})
    if not isinstance(switch, (bool, dict)) or not isinstance(options, dict):
        raise ValueError(f"Use a boolean or settings object for use_{block} and an object for {block}.")
    if "enabled" in options and (not isinstance(options["enabled"], bool) or
                                 isinstance(switch, bool) and switch != options["enabled"]):
        raise ValueError(f"Invalid or conflicting {block}.enabled.")
    if isinstance(switch, dict):
        if any(type(options[k]) is not type(switch[k]) or options[k] != switch[k] for k in options.keys() & switch.keys()):
            raise ValueError(f"Conflicting {block} settings.")
        options = {**options, **switch}
        switch = options.get("enabled", True)
    if not isinstance(switch, bool):
        raise ValueError(f"Use a boolean for {block}.enabled.")
    return switch, options


def feature_options(params, block):
    enabled, options = _feature_config(params, block)
    return options if enabled else None


def _choices(params):
    for key in ("use_one_hot", "one_hot_drop_first"):
        if key in params and not isinstance(params[key], bool):
            raise ValueError(f"{key} must be a boolean.")
    if "one_hot_column" in params and (not isinstance(params["one_hot_column"], str)
                                       or not params["one_hot_column"].strip()):
        raise ValueError("Choose a one_hot_column name.")
    choices = {}
    for source in (params, params.get("physchem"), params.get("use_physchem")):
        if not isinstance(source, dict):
            continue
        for key in DEFAULTS.keys() & source.keys():
            value = source[key]
            if key == "missing_strategy" and value not in ("mean", "median", "zero", "drop"):
                raise ValueError("Choose mean, median, zero or drop for missing_strategy.")
            if key == "use_resampling" and not isinstance(value, bool):
                raise ValueError("use_resampling must be a boolean.")
            if key in choices and choices[key] != value:
                raise ValueError(f"Conflicting values for {key}.")
            choices[key] = value
    return choices


def _descriptors(selected):
    if not isinstance(selected, list) or not all(isinstance(name, str) for name in selected):
        raise ValueError("Select a list of descriptor names.")
    return [name.strip() for name in selected if name.strip()]


def _fingerprints(options):
    kind = options.get("type", "Morgan")
    types = {"morgan": "Morgan", "rdkit": "RDKit", "topological": "Topological"}
    if not isinstance(kind, str) or kind.lower() not in types:
        raise ValueError("Choose Morgan, RDKit or topological fingerprints.")
    kind = types[kind.lower()]
    bits = options.get("nbits", 2048)
    radius = None if kind == "Topological" else options.get("radius", 3)
    if type(bits) is not int or bits < 1 or (kind != "Topological" and (type(radius) is not int or radius < 1)):
        raise ValueError("Choose positive integers for the fingerprint radius or path and bit count.")
    return {"type": kind, "nbits": bits, "radius": radius}


def snapshot(params):
    """Preserve explicit false vs omitted for clients that configure only at fit."""
    choices = _choices(params)
    physchem = feature_options(params, "physchem")
    fingerprints = feature_options(params, "fingerprints")
    enabled = physchem is not None
    # Older clients sent the hidden descriptor control even when switched off.
    if not enabled:
        choices.pop("missing_strategy", None)
    return {
        "version": 1, "descriptors_enabled": enabled,
        "descriptors": _descriptors(physchem.get("descriptors", DEFAULT_DESCRIPTORS)) if enabled else [],
        "fingerprints": _fingerprints(fingerprints) if fingerprints is not None else None,
        "one_hot": {
            "requested": params.get("use_one_hot", False),
            "column": params.get("one_hot_column", "protein_id"),
            "drop_first": params.get("one_hot_drop_first", False),
        },
        "explicit": sorted(choices), **DEFAULTS, **choices,
    }


def _check_features(params, stored):
    """Only compare explicitly repeated construction choices, including partial options."""
    def conflict(name):
        raise ValueError(f"{name} differs from the processed data. Process the data again.")

    for block, enabled in (("physchem", stored["descriptors_enabled"]),
                           ("fingerprints", stored.get("fingerprints") is not None)):
        # A fit request may repeat options without repeating the switch.
        selected, options = _feature_config(params, block, default=enabled)
        if selected != enabled:
            conflict(block)
        if not enabled:
            fields = {"descriptors"} if block == "physchem" else {"type", "radius", "nbits"}
            if fields.intersection(options):
                conflict(block)
            continue
        if block == "physchem":
            if "descriptors" in options and _descriptors(options["descriptors"]) != stored.get("descriptors"):
                conflict("Descriptor selection")
        elif _fingerprints({**stored["fingerprints"], **options}) != stored["fingerprints"]:
            conflict("Fingerprint configuration")
    for key, field in (("use_one_hot", "requested"), ("one_hot_column", "column"),
                       ("one_hot_drop_first", "drop_first")):
        if key in params and params[key] != stored.get("one_hot", {}).get(field):
            conflict(key)


def resolve(params, stored=None):
    """Resolve fit choices against the owner-bound snapshot or a legacy X/y pair."""
    choices = _choices(params)
    if stored is None:
        feature_options(params, "physchem")
        return {**DEFAULTS, **choices}
    if stored.get("version") != 1:
        raise ValueError("Process the data again to refresh preprocessing settings.")
    _check_features(params, stored)
    for key, value in choices.items():
        if (key in stored["explicit"] or (key == "missing_strategy" and not stored["descriptors_enabled"])) and value != stored[key]:
            raise ValueError(f"{key} differs from the processed data. Process the data again.")
    return {key: choices.get(key, stored[key]) for key in DEFAULTS}


class InfeasibleSplit(ValueError):
    def __init__(self, message, reason, y, partition):
        super().__init__(message)
        self.reason = reason
        self.partition = partition
        self.counts = {str(label): int((y == label).sum()) for label in (0, 1)}


def minority_count(y, partition="training"):
    if not len(y):
        raise InfeasibleSplit("No evaluable rows remain.", "NO_EVALUABLE_ROWS", y, partition)
    if y.dtype.kind not in "iuf" or not y.isin([0, 1]).all():
        raise InfeasibleSplit("Expected binary activity labels.", "INVALID_LABELS", y, partition)
    counts = y.value_counts()
    if len(counts) != 2 or counts.min() == 0:
        raise InfeasibleSplit("Both activity classes must remain in each partition after filtering.",
                              "ONE_CLASS_ACTIVE" if y.iloc[0] else "ONE_CLASS_INACTIVE", y, partition)
    return int(counts.min())


def split_data(X, y, settings, test_size, seed):
    """Drop incomplete cases separately after the fixed, stratified outer split."""
    if not X.index.equals(y.index) or not y.index.is_unique:
        raise InfeasibleSplit("Feature and label rows must align.", "ROW_MISMATCH", y, "input")
    if minority_count(y, "input") < 2:
        raise InfeasibleSplit("Splitting needs at least two rows of each activity class.",
                              "SINGLETON_MINORITY", y, "input")
    if isinstance(test_size, bool) or not isinstance(test_size, (int, float)) or not 0 < test_size < 1:
        raise InfeasibleSplit("Use a numeric test_size between zero and one.", "INVALID_TEST_SIZE", y, "input")
    if not 2 <= ceil(len(y) * test_size) <= len(y) - 2:
        raise InfeasibleSplit("Each partition needs at least two rows.", "PARTITION_TOO_SMALL", y, "input")
    train, test, train_y, test_y = train_test_split(
        X, y, test_size=float(test_size), random_state=seed, stratify=y,
    )
    counts = {"train_before_filter": len(train), "test_before_filter": len(test)}
    if settings["missing_strategy"] == "drop":
        train = train.dropna()
        test = test.dropna()
        train_y, test_y = train_y.loc[train.index], test_y.loc[test.index]
    support = minority_count(train_y)
    minority_count(test_y, "test")
    if support < 2:
        if settings["use_resampling"]:
            raise InfeasibleSplit("SMOTE-Tomek needs at least two training rows per class in every fit.",
                                  "INSUFFICIENT_SMOTE_SUPPORT", train_y, "training")
        raise InfeasibleSplit("Training needs at least two rows per class.", "SINGLETON_MINORITY", train_y, "training")
    counts.update(train_retained=len(train), test_retained=len(test),
                  train_dropped=counts["train_before_filter"] - len(train),
                  test_dropped=counts["test_before_filter"] - len(test))
    return (train.rename(columns=str), test.rename(columns=str),
            train_y.astype(int), test_y.astype(int)), counts


def training_folds(y):
    if minority_count(y) < CV_FOLDS:
        raise InfeasibleSplit("Three-fold tuning needs at least three training rows of each class after filtering.",
                              "INSUFFICIENT_CV_SUPPORT", y, "training")
    folds = list(StratifiedKFold(CV_FOLDS).split(y, y))
    for index, (train, valid) in enumerate(folds):
        if minority_count(y.iloc[train], f"cv_train_{index}") < 2:
            raise InfeasibleSplit("Each fit needs two training rows per class.", "SINGLETON_MINORITY",
                                  y.iloc[train], f"cv_train_{index}")
        minority_count(y.iloc[valid], f"cv_validation_{index}")
    return folds


def check_statistics(X, strategy, folds=None):
    if strategy in ("mean", "median"):
        # Check the actual fit subsets. A statistic undefined in a fold would
        # otherwise cause SimpleImputer to silently remove that input column.
        for indices in ([train for train, _ in folds] if folds else [slice(None)]):
            missing = X.iloc[indices].isna().all()
            if missing.any():
                name = X.columns[missing][0]
                raise ValueError(f"No training values for {name} in a fit. Choose zero fill or remove this feature.")


def build_pipeline(model, settings, y, seed, folds=None, *, one_hot=None):
    strategy = settings["missing_strategy"]
    if strategy == "drop":
        # Filtering is paired with y at split time. At inference reject
        # incomplete batches even for classifiers with native NaN support.
        steps = [("complete_rows", FunctionTransformer(validate=True, feature_names_out="one-to-one"))]
    else:
        imputer = (SimpleImputer(strategy="constant", fill_value=0, keep_empty_features=True)
                   if strategy == "zero" else SimpleImputer(strategy=strategy))
        steps = [("imputer", imputer)]

    if one_hot and one_hot["enabled"]:
        encoder = OneHotEncoder(handle_unknown="ignore", sparse_output=False,
                                drop="first" if one_hot["drop_first"] else None)
        # Cloning the pipeline in GridSearchCV gives each fit its own vocabulary.
        steps.insert(0, ("features", ColumnTransformer(
            [("one_hot", encoder, [one_hot["column"]])], remainder="passthrough",
            verbose_feature_names_out=False,
        )))

    support = minority_count(y)
    if settings["use_resampling"]:
        if folds:
            support = min(minority_count(y.iloc[train]) for train, _ in folds)
        if support < 2:
            raise ValueError("SMOTE-Tomek needs at least two training rows per class in every fit.")
        smote = SMOTE(random_state=seed, k_neighbors=min(5, support - 1))
        steps.append(("resampler", SMOTETomek(random_state=seed, n_jobs=1, smote=smote)))
    steps.append(("model", model))
    return (ImbalancedPipeline if settings["use_resampling"] else Pipeline)(steps)


def fitted_settings(pipeline, requested, split_counts, seed, *, tuning=False):
    """Read effective steps and actual Tomek survivors from the fitted refit."""
    imputer = pipeline.named_steps.get("imputer")
    sampler = pipeline.named_steps.get("resampler")
    strategy = imputer.strategy if imputer is not None else "drop"
    if strategy == "constant" and imputer.fill_value == 0:
        strategy = "zero"
    if strategy != requested["missing_strategy"] or (sampler is not None) != requested["use_resampling"]:
        raise ValueError("Fitted preprocessing differs from the requested settings.")
    features = pipeline.named_steps.get("features")
    expected = features.get_feature_names_out() if features is not None else pipeline.feature_names_in_
    numeric = imputer if imputer is not None else pipeline.named_steps["complete_rows"]
    names = numeric.get_feature_names_out(expected).tolist()
    if names != list(expected) or len(names) != pipeline.named_steps["model"].n_features_in_:
        raise ValueError("Preprocessing changed the ordered feature schema.")
    encoding = {}
    if features is not None:
        encoder = features.named_transformers_["one_hot"]
        encoding["one_hot"] = {
            "column": encoder.feature_names_in_[0], "categories": encoder.categories_[0].tolist(),
            "drop_first": encoder.drop == "first", "handle_unknown": encoder.handle_unknown,
        }
    rows = len(sampler.tomek_.sample_indices_) if sampler is not None else split_counts["train_retained"]
    return {
        "requested": requested,
        "imputer_strategy": strategy,
        "imputer": imputer.strategy if imputer is not None else None,
        "fill_value": imputer.fill_value if imputer is not None else None,
        "resampling": sampler is not None,
        "sampler": type(sampler).__name__ if sampler is not None else None,
        "k_neighbors": sampler.smote_.k_neighbors if sampler is not None else None,
        "seed": seed,
        "fit_scope": "inside_each_cv_training_fold" if tuning else "training_partition_only",
        "persisted_in_model_pipeline": True,
        "row_filter": "after_outer_split" if strategy == "drop" else None,
        "inference_requires_complete_rows": strategy == "drop",
        "transformed_feature_names": names,
        **encoding,
        **split_counts, "train_after_sampling": rows,
        **({"cv_folds": CV_FOLDS, "selection_score": "f1_weighted",
            "refit_scope": "training_partition_only"} if tuning else {}),
    }
