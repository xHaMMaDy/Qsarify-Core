# Frozen Target Intelligence Benchmark Evaluation — 2026-09-17

## Scope

The evaluator was run against `ti-benchmark-v1-frozen` using 20 frozen accepted cases and 20 deterministic reports generated from the live public-source retrieval path. No LLM enhancement was enabled. The report outputs and metrics JSON are the authoritative machine-readable artifacts.

## Aggregate metrics

| Metric | Value |
|---|---:|
| Cases evaluated | 20 |
| Precision@1 | 0.3000 |
| Precision@5 | 0.1000 |
| Recall@10 | 0.1458 |
| Mean reciprocal rank | 0.3313 |
| NDCG@10 | 0.1762 |
| UniProt normalization F1 | 0.0778 |
| Citation correctness | 0.0000 |

## Output coverage

- 20/20 frozen case IDs have saved report outputs.
- Two cases returned fewer than three targets: TI-STARTER-010 returned 0; TI-STARTER-018 returned 1.
- Citation correctness is zero because live deterministic reports returned current source identifiers that did not overlap the frozen case evidence identifiers. This is a measurable source/retrieval alignment failure, not missing evaluator output.

## Interpretation

These results do not meet the project’s provisional gates and must not be presented as evidence of strong Target Intelligence ranking performance. They are a reproducible baseline for the deterministic retrieval configuration used here. The low normalization and citation scores indicate that the frozen benchmark’s source-grounding protocol must be aligned with the retrieval snapshot or the retrieval run must be evaluated against a frozen source snapshot rather than current live search results.

The results are not clinical evidence, OECD validation, or proof of therapeutic-target superiority.

## Artifacts

- Frozen cases: `benchmark_cases.v1-frozen-gold.csv`
- Saved reports: `benchmark_reports.v1-frozen.jsonl`
- Metrics: `benchmark_metrics.v1-frozen.json`
- Generator: `backend/experiments/generate_frozen_benchmark_reports.py`
- Evaluator: `backend/experiments/evaluate_target_intelligence_benchmark.py`

## Verification

- Backend tests after evaluator normalization fix: 168 passed.
