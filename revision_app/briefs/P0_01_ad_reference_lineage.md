# P0-01 applicability-domain reference lineage

## Objective

Fix the Workspace applicability-domain reference lineage so prediction-time similarity uses the immutable fitted reference membership for the selected artifact. The current audits show that deployment can reconstruct references from one associated dataset, admit held-out or unrelated rows, omit fitted rows through ordering and the 10,000-row cap, and mix target support.

Read the Master Audit entry P0-01 and the source reports before editing.

- `revision_app/reports/MASTER_AUDIT_v4.md`
- `revision_app/reports/SA01_chemical_standardization_REPORT.md`
- `revision_app/reports/SA04_descriptors_fingerprints_REPORT.md`
- `revision_app/reports/SA08_applicability_domain_REPORT.md`
- `revision_app/reports/SA09_training_inference_REPORT.md`

## Required work

1. Trace how Workspace fitting persists scaffold partitions, reference structures, target identity, feature schema and deployment metadata.
2. Persist an explicit, versioned fitted-reference manifest or an equivalent artifact-owned membership. It must retain stable row identity, curated parent identity, target identity and ordered feature representation. Do not silently fall back to an arbitrary associated dataset for a fitted artifact.
3. Make prediction-time reference loading use that artifact-owned membership. If the manifest is unavailable or incompatible, return a clear unavailable/error state instead of manufacturing a similarity score.
4. Preserve target-specific scope. A pooled model may expose pooled support, but it must report fitted target counts and must not imply support for a target with zero fitted observations.
5. Keep the existing similarity thresholds and prediction semantics unless the test demonstrates that the current labels are wrong. Do not change benchmark data or archived evidence.
6. Add focused tests for reversed dataset order, conflicting labels, unrelated records, an exact match after position 10,000, held-out exclusion, target-specific membership, missing manifest and incompatible schema. Include a regression test for a pooled target with zero fitted observations.
7. Update the relevant v4 Methods and limitation wording so it describes the effective reference lineage and any deliberate pooled-scope limitation. Do not claim hosted behavior until staging verification is complete.
8. Add a CHANGELOG_v4 entry describing the code change, why it was needed, test evidence and manuscript impact. Mark manuscript impact `done` only when the text change is actually made.

## Constraints

- Work only on the Workspace applicability-domain path, its tests, the directly affected manuscript sentences and the changelog entry. Avoid unrelated cleanup.
- Do not call production or staging endpoints and do not deploy.
- Preserve backward compatibility for existing valid artifacts where safe. If an old artifact lacks the required manifest, fail closed with a migration message.
- Do not change the bundled AD Predict path unless a shared schema change requires a compatibility adjustment. If it does, add a separate test for the bundled path and explain it in the report.

## Required report

The report must include files changed, before/after behavior, exact tests and results, migration behavior for old artifacts, remaining limitations, and a **Manuscript impact** section naming each changed sentence and its final wording. End with a clear status of `PASS`, `PASS WITH FIXES`, or `FAIL` for the implementation and tests.
