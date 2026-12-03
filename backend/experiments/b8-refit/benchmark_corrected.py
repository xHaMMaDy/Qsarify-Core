"""Run corrected Table 3 and add the bundled predictor's 200-tree configuration."""

import sys
from pathlib import Path

from rdkit import RDLogger

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import run_benchmark
from run_repeated_benchmark import main, parse_args


if __name__ == "__main__":
    RDLogger.DisableLog("rdApp.warning")
    base_registry = run_benchmark.get_models
    candidate_name = "RandomForestClassifier200"

    def model_registry():
        models = base_registry()
        candidate = models["RandomForestClassifier"].__class__(
            **{**models["RandomForestClassifier"].get_params(), "n_estimators": 200},
        )
        return {**models, candidate_name: candidate}

    args = parse_args()
    args.models = f"{args.models},{candidate_name}"
    run_benchmark.get_models = model_registry
    main(args)
