# P0-01 follow-up fix

## Finding to fix

The independent cross-check of P0-01 found that `train_workspace_dataset` constructs the fitted-reference manifest from the outer scaffold training indices before estimator-specific fitting. A pooled neural network with internal early stopping reserved validation rows. The manifest counted target B as fitted even though B appeared only in the early-stopping validation subset and contributed no rows to model-weight updates. The prediction route then accepted B and returned `IN_DOMAIN` at 1.0.

Read these reports and the current diff first.

- `revision_app/reports/P0_01_ad_reference_lineage_REPORT.md`
- `revision_app/reports/P0_01_ad_reference_lineage__verify_REPORT.md`
- `revision_app/reports/MASTER_AUDIT_v4.md`

## Required work

1. Make fitted-reference membership candidate-specific and match the rows actually used to fit model parameters. For estimators with internal validation or automatic early stopping, exclude validation-only rows from fitted fingerprints and per-target counts. Preserve ordinary estimators' full fitting membership.
2. Ensure the same optimization membership drives candidate AD summaries and the saved sidecar. The manifest must record enough metadata to explain the membership and whether an estimator used internal validation.
3. Add a regression test using a real `MLPClassifier` or equivalent estimator where a target occurs only in early-stopping validation. The saved manifest must record that target with count zero and prediction must return `422 target_not_fitted` before inference. Add coverage for automatic histogram-gradient early stopping if the production path enables it.
4. Re-run the focused fitted-reference tests and the full backend suite with the project’s stable Windows setting `LOKY_MAX_CPU_COUNT=1`, `PYTHON_DOTENV_DISABLED=1`, `QSARIFY_QUEUE_WORKERS=0` and an empty worker URL. Report exact counts and any environment limitation.
5. Correct the P0-01 manuscript wording so it does not describe the interim behavior as final. Keep the exact fitted-membership claim only after the regression passes. Preserve the pooled-scope limitation.
6. Update `CHANGELOG_v4.md` with a follow-up entry that links the failed cross-check and records the corrected candidate-specific membership. Do not rewrite the historical entry. Mark manuscript impact done only if the wording is updated in this task.

## Constraints

- Edit only the Workspace training/reference implementation, its tests, the directly affected v4 manuscript sentences and the changelog entry.
- Do not deploy or call staging or production.
- Do not weaken or remove the existing P0-01 tests. Do not change the similarity thresholds.
- Do not change unrelated model-selection behavior.

## Required report

Include the root cause, exact before/after target counts for the early-stopping fixture, focused and full-suite test results, remaining limitations, and a **Manuscript impact** section. End with `PASS`, `PASS WITH FIXES`, or `FAIL`.
