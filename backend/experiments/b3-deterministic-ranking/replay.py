"""Reorder archived candidates offline and evaluate them against the same case references.

From the project root, run:
    python -B backend/experiments/b3-deterministic-ranking/replay.py
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

OUTPUT_DIR = Path(__file__).resolve().parent
BACKEND = OUTPUT_DIR.parents[1]
ARCHIVE = BACKEND.parent / "docs" / "target-intelligence"
sys.path.insert(0, str(BACKEND))

from services.target_intelligence import candidate_rank_key
from services.target_intelligence_benchmark import evaluate_benchmark, load_gold_cases, load_reports


def replay(archive_version, cases, cases_path):
    reports_path = ARCHIVE / f"benchmark_reports.{archive_version}.jsonl"
    metrics_path = ARCHIVE / f"benchmark_metrics.{archive_version}.json"
    reports = load_reports(reports_path)
    before = evaluate_benchmark(cases, reports)
    archived = json.loads(metrics_path.read_text(encoding="utf-8-sig"))
    if before["cases_evaluated"] != archived["cases_evaluated"]:
        raise ValueError(f"Case count differs from {metrics_path.name}")
    for metric, value in archived["metrics"].items():
        if not math.isclose(before["metrics"][metric], value, rel_tol=0, abs_tol=1e-12):
            raise ValueError(f"{metric} differs from {metrics_path.name} before reordering")

    def rank_key(entry):
        input_index, target = entry
        return candidate_rank_key(target["scores"]["composite"], target["identifiers"]["uniprot"], input_index)

    ordered_targets = {}
    for case_id, report in reports.items():
        indexed_targets = enumerate(report["targets"])
        report["targets"] = [target for _, target in sorted(indexed_targets, key=rank_key)]
        ordered_targets[case_id] = []
        for rank, target in enumerate(report["targets"], start=1):
            target["rank"] = rank
            explanations = target["scores"]["explanations"]
            explanations["unique_source_count"] = len(set(target["evidence"]))
            explanations["scoring_hits"] = explanations["literature_hits"]
            ordered_targets[case_id].append({
                "rank": rank,
                "uniprot": target["identifiers"]["uniprot"],
                "composite": target["scores"]["composite"],
                "unique_source_count": explanations["unique_source_count"],
                "scoring_hits": explanations["scoring_hits"],
            })

    after = evaluate_benchmark(cases, reports)
    for case in after["per_case"]:
        case["ordered_targets"] = ordered_targets[case["case_id"]]
    after["input_files"] = [path.relative_to(BACKEND.parent).as_posix() for path in (cases_path, reports_path, metrics_path)]
    after["archived_order_metrics"] = before["metrics"]
    after["rank_rule"] = candidate_rank_key.__doc__
    return after


def main():
    cases_path = ARCHIVE / "benchmark_cases.v1-frozen-gold.csv"
    cases = load_gold_cases(cases_path)
    for run, archive_version in [("live-source", "v1-frozen"), ("frozen-source", "v1-frozen-source")]:
        result = replay(archive_version, cases, cases_path)
        output = OUTPUT_DIR / f"benchmark_metrics.{run}.deterministic.json"
        output.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
        print(json.dumps({"output": output.name, "cases": result["cases_evaluated"], "metrics": result["metrics"]}))


if __name__ == "__main__":
    main()
