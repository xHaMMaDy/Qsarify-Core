# P0-05 Workspace candidate selection

13 December 2026 · Local implementation and review follow-up

## Implementation

The Workspace uses the same scaffold-disjoint partition to compare candidates and choose a model. Following the exploratory reporting option in the v4 Master Audit, `workspace_training.py` identifies the comparison as `exploratory_model_selection` and sets `independent_evaluation` to false. It records the split method, scaffold grouping, seed, schema version and comparison count. Existing API keys and the split ledger's `test` code remain compatible.

Each target-specific or pooled group maximizes MCC for classification or R² for regression. Finite negative scores and zero remain eligible. Ties follow the first occurrence in request order and the group records all tied leaders. Nonfinite criteria are unavailable. For singleton or constant comparison responses, R² and the selection score are null with a reason, while MAE remains available. This supersedes the forced zero described in the earlier analysis. A group without a finite score has no winner.

`workspace_training_jobs.py` preserves selection details in group and candidate summaries, registered manifests and model cards. The private manifest also records split assignments and fitted-reference rows. Public downloads omit these rows and assignments. The candidate review panel shows the ranking metric first, renders nested values, and flags missing or incomplete provenance on older records. Approval requires confirmation and leaves the exploratory warning visible. Ranking alone triggers neither approval nor deployment.

## Review fix

The three cases of `test_selection_download_scope` shared the in-memory rate-limit counters used by the public artifact tests. The review recorded HTTP 429 responses before the privacy assertions could run. A function-scoped fixture in `backend/tests/test_workspace_selection.py` now calls `qsarify_app.limiter.reset()` before each case and in a `finally` block after it. Only this test uses the fixture. The limiter stays enabled throughout each case. The follow-up changed no application logic, scientific criteria, existing privacy tests or assertions.

## Verification

From `backend/`, used the local virtual environment with `PYTHON_DOTENV_DISABLED=1`, `QSARIFY_QUEUE_WORKERS=0`, an empty `QSARIFY_MODEL_WORKER_URL` and `LOKY_MAX_CPU_COUNT`, `OMP_NUM_THREADS`, `OPENBLAS_NUM_THREADS` and `MKL_NUM_THREADS` each set to 1.

```powershell
.\.venv\Scripts\python.exe -B -m pytest -q -p no:cacheprovider tests/test_workspace_selection.py tests/test_workspace_public_artifacts.py tests/test_workspace_training.py tests/test_workspace_training_jobs.py tests/test_workspace_training_worker.py tests/test_workspace_fitted_reference.py tests/test_workspace_prediction.py
```

- **147 passed in 40.11 s** in one process. Changing only comparison responses changed the winning family in all four combinations of task and architecture while fitted membership and predictions stayed fixed. The suite also verified ties, unavailable criteria, legacy summaries, per-group registration, private manifest checksums and model, manifest and ZIP download scope.
- **20 passed in 3.37 s** on a separate verbose run of the first two modules in the same order. All three public privacy cases (complete, absent and incomplete registration) reached and passed their payload assertions after the selection downloads.
- **1 passed** with `node --test __tests__/workspace-selection.test.cjs` from `frontend/`, using installed Chrome and local dependencies via `NODE_PATH`. The offline test exercised the actual panel, score formatting, provenance warnings, role-based download links and explicit approval.

## Limitations

The synthetic checks establish that selection depends on the comparison responses. They cannot quantify bias on archived datasets or establish independent performance for the chosen model. Local stores and an offline UI simulated registration and review. No hosted checks, deployment or manuscript edits were performed in this follow-up.

## Manuscript impact

In v4 Methods, **Target Modeling Workspace**, revise the sentence describing candidate-review metrics to read “Within each target-specific or pooled group, the Workspace ranks candidates on one scaffold-disjoint comparison partition by Matthews correlation coefficient for classification or R² for regression. Because the same observations guide selection, these scores cannot independently estimate the selected model’s performance. Deployment requires explicit approval.”

The parent task handles this manuscript change. The test fixture requires no additional change to the paper.
