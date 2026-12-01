# Target Intelligence Benchmark Review Outcome — 2026-09-17

## Decision

The independent review of candidate version `ti-benchmark-v1-review-candidate` is **conditionally accepted after corrections**. It is not frozen as supplied and must not yet be used to report Target Intelligence performance metrics.

Reviewer identifier: `EXT-REV-2026-01` (anonymous)  
Review completed: 2026-09-16  
Cases reviewed: 20 across 12 disease contexts  
Overall reviewer confidence: moderate

## Review counts

- Accepted as supplied: 3 cases.
- Accepted with corrections: 13 cases.
- Needs more evidence: 4 cases.
- Excluded: 0, with TI-STARTER-019 conditionally excluded unless asthma-specific evidence is supplied or the case is replaced.
- Expected targets accepted: 62 of 75.
- Identity corrections: 2 BACE1 accession entries.
- Evidence corrections: 7 target-level entries.
- Target removals: 4 entries.

## Required corrections before freezing

1. Correct BACE1 from UniProt `Q9Y5Z0` (BACE2) to `P56817` (BACE1) in TI-STARTER-001 and TI-STARTER-002.
2. Remove BRCA1 from the breast-cancer QSAR target set in TI-STARTER-005 or reframe it explicitly as a genomic biomarker/stratifier.
3. Remove APC from the colorectal-cancer targeted-therapy/QSAR set in TI-STARTER-015 or reframe it explicitly as a genomic biomarker.
4. Keep antibody-only and biologic targets in explicit modality strata; do not pool them into small-molecule QSAR tracks.
5. Resolve the ERBB2 and SLC5A2 panel inconsistencies between paired cases.
6. Replace or substantiate TI-STARTER-019 with asthma-specific evidence; preferred replacement targets are validated type-2 asthma targets such as IL5/IL5R, IL4R, TSLP, or IgE, subject to source review.
7. Add disease-specific evidence for the inflammatory cases and per-target source mapping.
8. Update GBA to GBA1 where the gene symbol is intended.
9. Run ChEMBL mapping, activity-count, and endpoint-compatibility audits per target before freezing.

The companion file `benchmark_v1_modality_mapping.csv` records the current non-exhaustive modality strata and pooling rules. It is a review/audit input, not a substitute for ChEMBL evidence.

## Corrected candidate update — 2026-09-17

TI-STARTER-019 has been replaced in the corrected candidate with a severe-asthma type-2 inflammation case covering IL5, IL5RA, IL4R, and TSLP. The candidate cites the GINA 2026 strategy report and UniProt entries, and remains `correction_pending_source_audit` until disease-specific source and ChEMBL compatibility checks are completed. The original starter row remains unchanged for auditability.

## Publication consequence

The review supports reporting benchmark curation as an independent review outcome, but it does not support reporting Target Intelligence ranking metrics yet. The evaluator must remain fail-closed until a corrected, source-backed, versioned benchmark is frozen.

## Evidence boundary

This review does not constitute clinical advice, OECD validation, or proof that QSARify identifies superior therapeutic targets.
