"""Export the committed activity curation's one-row-per-group training input."""

import json
import sys
from pathlib import Path

import pandas as pd
from rdkit import RDLogger

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))

from experiments.run_benchmark import prepare_benchmark_frame, sha256_file


def main():
    source = HERE.parent / "b1-activity-qualifiers" / "pooled_with_relations.csv"
    destination = HERE / "corrected_training.csv"
    frame = pd.read_csv(source, low_memory=False)
    clean, audit = prepare_benchmark_frame(frame, one_hot_column="target_name")

    # CSV readers must be able to reimport the observations and apply the saved cutoff.
    for column in ("activity_measurements", "standard_relations"):
        clean[column] = clean[column].map(lambda value: json.dumps(value, separators=(",", ":")))
    clean.to_csv(destination, index=False, lineterminator="\n")
    print(json.dumps({
        "source_sha256": sha256_file(source),
        "export_sha256": sha256_file(destination),
        "retained_rows": len(clean),
        "class_counts": clean["bioactivity_class"].value_counts().to_dict(),
        "source_audit": audit,
    }, indent=2))


if __name__ == "__main__":
    RDLogger.DisableLog("rdApp.warning")
    main()
