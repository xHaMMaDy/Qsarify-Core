# Evaluation Benchmark and Independent Review Plan

## 1. Benchmark objective

Evaluate whether the assistant retrieves, normalizes, ranks, and explains disease–target relationships accurately enough to support reproducible research planning.

## 2. Benchmark structure

Version 1 should contain approximately 20 diverse diseases spanning multiple biological areas. Each case must have:

- normalized disease concept and aliases;
- a curated set of known human protein targets;
- supporting source IDs and evidence tiers;
- optionally, known QSAR-ready and QSAR-unready targets;
- a source-freeze date;
- curator and review metadata.

The template is in `benchmark_cases.template.csv`. No gold-standard target should be invented for convenience; each case requires source-backed curation.

## 3. Evaluation protocol

1. Freeze benchmark version and source snapshots.
2. Run the assistant with fixed provider/model/configuration.
3. Record top-1, top-5, and top-10 output.
4. Compare normalized identifiers against the gold set.
5. Audit every citation and evidence excerpt.
6. Evaluate QSAR-readiness labels separately from biological relevance.
7. Submit blinded reports to an independent qualified expert.
8. Store the anonymous review, qualification statement, review date, and benchmark version.

## 4. Metrics

- Target normalization exact-match accuracy and F1.
- Precision@1, Precision@5, Precision@10.
- Recall@10.
- Mean reciprocal rank and NDCG@10.
- Citation identifier correctness.
- Citation-to-claim entailment rate.
- Unsupported-claim/hallucination rate.
- Conflict-detection recall.
- QSAR-readiness agreement with curated labels.
- Expert agreement and confidence.
- Median and p95 latency.
- Provider cost per completed report.
- Reproducibility across repeated runs with frozen inputs.

## 5. Provisional release gates

These are starting gates, not claims of achieved performance:

- >=95% exact target-identifier accuracy on accepted mappings.
- >=98% citation identifier/link correctness.
- <=5% unsupported important claims.
- >=0.70 recall@10 against the curated target set.
- 100% of completed reports contain retrieval date, source IDs, score version, and configuration.
- No critical cross-user, secret-leak, deletion, or prompt-injection failure.

The independent expert may revise the thresholds before final publication.

## 6. Required artifacts

- Frozen benchmark manifest.
- Raw assistant outputs.
- Parsed/evaluated metrics.
- Citation audit table.
- Expert review form and anonymized response.
- Provider/model/configuration record.
- Reproduction instructions.
- Final evaluation report linked from the manuscript evidence package.
