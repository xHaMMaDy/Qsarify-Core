# Benchmark v1 Reconciliation Notes

The reviewer identified paired-case panel differences that must be explicit at freeze time:

- TI-STARTER-009 is the broad NSCLC actionable-driver panel and includes ERBB2; TI-STARTER-010 is a compatibility-guard subset that omits ERBB2 because the case focuses on alteration and endpoint compatibility for the listed subset.
- TI-STARTER-011 is the broad type-2-diabetes glucose-lowering panel and includes SLC5A2; TI-STARTER-012 is a ligand-assay/mechanism-class guard subset that omits SLC5A2 because transporter assay class is handled separately.
- TI-STARTER-003 and TI-STARTER-004 retain `GBA` in the original source rows but the canonical gene symbol for accession P04062 is recorded as `GBA1` in the corrected modality map. The freeze process should normalize the display symbol to `GBA1` while preserving the original source label as an alias.

These are evaluation-stratum annotations, not claims that the omitted targets are biologically irrelevant. The evaluator must compare target inclusion within each case’s declared scope and must not treat paired subsets as exhaustive truth sets.
