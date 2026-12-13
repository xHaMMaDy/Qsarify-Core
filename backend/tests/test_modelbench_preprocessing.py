"""ModelBench policy and split invariants on small numeric fixtures."""
import numpy as np
import pandas as pd
import pytest
from sklearn.tree import DecisionTreeClassifier

from services import modelbench_preprocessing as policy


@pytest.mark.parametrize("invalid", [
    {"use_physchem": None}, {"physchem": None}, {"use_physchem": {"enabled": 1}},
    {"use_physchem": True, "physchem": {"enabled": False}},
    {"use_resampling": "false"}, {"use_resampling": 0}, {"use_resampling": None},
    {"missing_strategy": None}, {"physchem": {"missing_strategy": "bogus"}},
    {"use_physchem": {"missing_strategy": "zero"}, "physchem": {"missing_strategy": "drop"}},
    {"use_resampling": False, "use_physchem": {"use_resampling": True}},
    {"physchem": {"missing_strategy": "mean"}, "missing_strategy": "zero"},
])
def test_invalid_or_conflicting_controls(invalid):
    for parse in (policy.snapshot, policy.resolve):
        with pytest.raises(ValueError):
            parse(invalid)


def test_explicit_false_omissions_aliases_and_legacy_stores():
    inline = {"use_physchem": {"missing_strategy": "median"}, "use_resampling": False}
    separate = {"use_physchem": True, "physchem": inline["use_physchem"], "use_resampling": False}
    stored = policy.snapshot(inline)
    assert stored == policy.snapshot(separate)
    expected = {"missing_strategy": "median", "use_resampling": False}
    assert policy.resolve({}, stored) == policy.resolve(inline) == expected
    assert policy.resolve({}) == policy.DEFAULTS
    assert policy.resolve(inline, policy.snapshot({"use_physchem": True})) == expected
    with pytest.raises(ValueError, match="use_resampling"):
        policy.resolve({"use_resampling": True}, stored)
    with pytest.raises(ValueError, match="refresh"):
        policy.resolve({}, {**stored, "version": 2})


def test_hidden_control_is_inapplicable_and_sampling_independent():
    stored = policy.snapshot({"use_physchem": False, "physchem": {"missing_strategy": "drop"},
                              "use_resampling": True})
    assert stored["descriptors_enabled"] is False
    assert policy.resolve({}, stored) == {"missing_strategy": "mean", "use_resampling": True}
    with pytest.raises(ValueError, match="missing_strategy"):
        policy.resolve({"missing_strategy": "drop"}, stored)


def test_fit_can_repeat_partial_or_normalized_construction_options():
    stored = policy.snapshot({"use_physchem": True, "use_fingerprints": {"type": "morgan"}})
    assert stored["fingerprints"] == {"type": "Morgan", "nbits": 2048, "radius": 3}
    assert policy.resolve({
        "physchem": {"enabled": True, "descriptors": stored["descriptors"], "missing_strategy": "zero"},
        "fingerprints": {"enabled": True, "type": "MORGAN", "nbits": 2048},
    }, stored) == {"missing_strategy": "zero", "use_resampling": False}
    for options in ({"fingerprints": {"radius": True}}, {"fingerprints": {"nbits": 2048.0}},
                    {"use_physchem": {"enabled": False}}, {"one_hot_drop_first": True}):
        with pytest.raises(ValueError):
            policy.resolve(options, stored)


def test_topological_radius_is_inapplicable_even_for_legacy_process_payload():
    stored = policy.snapshot({"use_fingerprints": {"type": "Topological", "nbits": 64, "radius": 4}})
    assert stored["fingerprints"] == {"type": "Topological", "nbits": 64, "radius": None}
    assert policy.resolve({"fingerprints": {"type": "topological", "nbits": 64}}, stored) == policy.DEFAULTS
    with pytest.raises(ValueError, match="Process the data again"):
        policy.resolve({"fingerprints": {"nbits": 128}}, stored)


@pytest.mark.parametrize("minority,k", [(8, 3), (10, 4)])
def test_neighbour_limit_uses_smallest_cv_training_subset(minority, k):
    y = pd.Series([0] * (30 - minority) + [1] * minority)
    X = pd.DataFrame({"a": range(30)})
    settings = policy.resolve({"use_resampling": True})
    (train, _, labels, _), _ = policy.split_data(X, y, settings, 0.2, 42)
    folds = policy.training_folds(labels)
    pipe = policy.build_pipeline(DecisionTreeClassifier(), settings, labels, 42, folds)
    assert pipe.named_steps["resampler"].smote.k_neighbors == k
    for fit, valid in folds:
        assert labels.iloc[fit].value_counts().min() > k
        assert len(labels.iloc[valid].unique()) == 2
        pipe.fit(train.iloc[fit], labels.iloc[fit])


@pytest.mark.parametrize("labels", [[0] * 8, [1] * 8, [0] * 7 + [1], [0] * 6 + [1] * 2])
def test_infeasible_fold_counts(labels):
    with pytest.raises(ValueError):
        policy.training_folds(pd.Series(labels))


def test_missing_mean_in_a_fold_and_zero_width_preservation():
    y = pd.Series([0, 1] * 6)
    X = pd.DataFrame({"sparse": [1.] + [np.nan] * 11, "other": range(12)})
    folds = policy.training_folds(y)
    for strategy in ("mean", "median"):
        policy.check_statistics(X, strategy)
        with pytest.raises(ValueError, match="sparse"):
            policy.check_statistics(X, strategy, folds)
    X["sparse"] = np.nan
    pipe = policy.build_pipeline(DecisionTreeClassifier(), policy.resolve({"missing_strategy": "zero"}), y, 42)
    pipe.fit(X, y)
    assert pipe.named_steps["model"].n_features_in_ == 2
    assert (pipe.named_steps["imputer"].transform(X)[:, 0] == 0).all()


def test_singleton_sampling_and_class_loss_after_drop():
    with pytest.raises(ValueError, match="SMOTE"):
        policy.build_pipeline(DecisionTreeClassifier(), policy.resolve({"use_resampling": True}),
                              pd.Series([0, 0, 1]), 42)
    X = pd.DataFrame({"a": [1., np.nan] * 10})
    with pytest.raises(ValueError, match="Both activity classes"):
        policy.split_data(X, pd.Series([0, 1] * 10), policy.resolve({"missing_strategy": "drop"}), 0.2, 42)
