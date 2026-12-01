# Manuscript and Publication Impact Plan

## 1. Claim boundary

Before implementation and evaluation, the manuscript must describe Target Intelligence as planned or future work. It must not claim that QSARify already performs literature-guided target recommendation.

After successful implementation and validation, the manuscript may describe it as an evidence-grounded target-prioritisation module, with the exact benchmark version, source set, provider/model configuration, and evaluation results.

## 2. Sections potentially affected

- Abstract: only after validated results exist.
- Introduction: motivate literature-to-QSAR target selection.
- System Design: add the retrieval, normalization, evidence, scoring, and LLM boundary.
- Data Collection: describe the handoff into ChEMBL retrieval.
- Results: report benchmark metrics and expert review, not unverified claims.
- Limitations: source coverage, publication bias, missing full text, model/provider variability, and QSAR-unready targets.
- Availability: document source code, configuration, benchmark, report schema, and reproducibility bundle.
- Ethics/safety: research support only; no clinical recommendation.

## 3. Figures and tables

Proposed additions:

- Figure: end-to-end literature-to-QSAR workflow.
- Figure: target card with independent biological/evidence/QSAR scores.
- Table: source coverage and evidence tiers.
- Table: benchmark ranking, citation, normalization, and expert-review metrics.
- Supplement: report schema, benchmark manifest, prompt/provider configuration, and audit examples.

## 4. OECD boundary

The assistant does not itself make an OECD QSAR validation claim. OECD-related claims remain restricted to the separately evidenced QSAR models, QMRFs, applicability-domain analyses, and independent review materials already tracked by the project.

## 5. Submission rule

Do not update the final manuscript with this feature until:

1. implementation is merged;
2. security and scientific tests pass;
3. benchmark results are reproducible;
4. expert review is complete;
5. manuscript tables/figures are regenerated from stored outputs.

## 6. Current implementation reconciliation (2026-09-12)

The local/beta source now contains a Target Modeling Workspace foundation,
structured AI study plans, real ChEMBL dataset handoff/curation/preparation,
durable separate/pooled training orchestration, candidate metrics and AD
summaries, approval-gated server-owned deployments, rollback metadata, and
single/bulk Model Playground prediction. These are implementation facts, not
claims of scientific validity.

The manuscript must still describe the workspace as beta/planned capability
until the benchmark cases, independent expert review, production queue and
monitoring, authenticated full collection-performance evidence, and final
security/cost audits are complete. No OECD validation, publication readiness,
or deployment readiness should be inferred from the current fixture-labelled
downstream E2E or the new lifecycle/UI/metrics evidence; those artifacts verify
product behavior and presentation, not scientific validity. Regression and
classification fixture metrics must not be presented as benchmark performance.
Deployment negative-path tests are security evidence, not deployment-readiness
or publication evidence.
The local security/cost audit is likewise an implementation control record and
must not be presented as scientific validation or provider billing validation.
The worker heartbeat is an operational beta feature and must not be described
as production availability or monitoring evidence until deployed supervision
and alerting are independently verified.
The VPS Docker artifacts and benchmark starter cases are implementation
handoff materials, not evidence of production deployment, scientific validity,
or independent review.
The lightweight personal-PC profile is a development convenience and should
not be described as a production deployment topology.
Local image builds and container smoke checks likewise verify packaging only;
they do not establish production availability or deployment readiness.
