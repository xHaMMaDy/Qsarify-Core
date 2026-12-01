# Manuscript Evidence Status — 2026-09-16

## Verified implementation evidence

- Backend test suite: 167 passed.
- Frontend production build: passed after restoring the pnpm dependency tree.
- Frontend ESLint: passed with no warnings or errors.
- Public and unauthenticated Playwright checks: 9 passed.
- Authenticated Playwright checks: 8 skipped because they require an authenticated Supabase test session and live authenticated data.
- The revised manuscript DOCX passed structural validation and rendered as a 17-page letter-format PDF.

## Manuscript artifacts

- DOCX: `Paper/QSARify An Integrated Web Platform for End-to-End QSAR-Based Drug Discovery_target-intelligence_v3.docx`
- PDF: `Paper/QSARify An Integrated Web Platform for End-to-End QSAR-Based Drug Discovery_target-intelligence_v3.pdf`
- DOCX SHA-256: `4698002D72E7F895EF3DD8D8EDCEAC2E9DDC34F98EB872490DF425336173F862`
- PDF SHA-256: `7DEE927617851BE5EB28AB3CEEDB63F664A43FB5D7A4149B75432AC5FFA3A393`

## Target Intelligence benchmark status

- `benchmark_cases.starter.csv` contains 20 cases across 12 disease contexts.
- Required fields are populated and case identifiers are unique.
- Cases include PubMed-linked evidence and normalized UniProt target accessions.
- All cases remain marked `starter_pending_expert_review`.
- The benchmark evaluator correctly refuses to produce metrics until accepted/reviewed source-backed gold cases are supplied.

## Manuscript claim boundary

The manuscript may describe Target Intelligence and the Target Modeling Workspace as beta implementation capabilities. It must not present the starter cases as a scientific gold set, claim validated ranking performance, claim independent expert agreement, or imply OECD validation from the current software and fixture evidence.

## Remaining external gates

1. Expert verification of disease context, target inclusion rules, UniProt normalization, ChEMBL mapping, endpoint compatibility, and ranking expectations.
2. Freeze an accepted benchmark version with reviewer identity/role, review date, and review metadata.
3. Run the evaluator against saved reports and the frozen benchmark.
4. Obtain independent expert review and record qualification and review date.
5. Update manuscript Results, tables, and figures only from the resulting evidence package.

## Review update — 2026-09-17

An independent review was returned for candidate version `ti-benchmark-v1-review-candidate`. The decision is conditional acceptance after corrections: 3 cases were accepted as supplied, 13 require corrections, and 4 require more evidence. The benchmark is not yet frozen and no ranking metrics should be added to the manuscript. Full details are recorded in `BENCHMARK_REVIEW_OUTCOME_2026-09-17.md`.

## ChEMBL audit update — 2026-09-17

The corrected candidate now maps 33/33 modality-map entries to human single-protein ChEMBL targets with no mapping errors. Endpoint-specific activity availability is recorded in `CHEMBL_AUDIT_2026-09-17.md`; full record-level assay compatibility remains open, so the benchmark is not frozen and no Target Intelligence performance metrics are reported.

## Freeze update — 2026-09-17

The independent reviewer issued `accept_for_benchmark_freeze` for `ti-benchmark-v1-frozen`. The frozen evaluator-compatible gold-case file contains 20 accepted cases. The evaluator has not yet produced performance metrics because saved report outputs for the 20 case IDs are not present; this remains a separate report-generation gate.

## Final curation update — 2026-09-17

The row-level dataset builder completed under the equality-only IC50/nM policy. It produced 100,840 retained rows before aggregation and 73,525 unique compound–target–endpoint groups from 154,965 raw records. Exclusion categories are preserved with row IDs and overlap-aware counts; `standard_flag=0` reconciles to 263. The frozen benchmark is ready for report generation and evaluator execution, but no ranking metrics exist until the 20 saved report outputs are generated.

## Final benchmark stamping — 2026-09-17

The reviewer-approved frozen files are stamped with frozen case statuses and frozen small-molecule track labels. The evaluator-compatible gold file contains 20 accepted cases. No ranking metrics are present until saved report outputs are generated.
