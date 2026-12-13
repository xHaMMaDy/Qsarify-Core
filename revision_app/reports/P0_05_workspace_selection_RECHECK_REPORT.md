# P0-05 Workspace selection recheck

**Technical verdict — PASS WITH FIXES. Independent sign-off remains open.**  
13 December 2026

The rate-limit fix passed. The outstanding deliverable is the implementation report at the filename required by the brief. This run used `gpt-6.2-astra`, the same model recorded in the prior review. The recorded implementation model was `gpt-6.3-astra`. The parent must assign the independent sign-off to a third model.

## Recheck evidence

| Check | Observed result |
|---|---|
| Limiter enforcement | Only the three parametrizations of `test_selection_download_scope` use the new function-scoped fixture. It resets the in-memory limiter at entry and in a `finally` block at teardown. A local probe using the actual fixture and decorated public-download view received the expected 404 for ten requests without a token, then 429 on request eleven. The first request after teardown again reached the view and returned 404. The limiter stayed enabled. |
| Workspace and privacy tests | From `backend/`, the local virtual environment ran the selection and public-artifacts modules in that order, then training, training-jobs, training-worker, fitted-reference and prediction, all in one pytest process. **147 passed in 48.86 s**. A separate run of the first two modules passed **20/20 in 5.05 s**, including complete, absent and incomplete registration. Both runs used the environment from the brief, `-B` and `-p no:cacheprovider`. |
| Scientific selection | In all four combinations of classification or regression and target-specific or pooled training, changing only the comparison responses switched the winning family while fitted membership and predictions stayed fixed. Each group maximized MCC or R² and recorded `independent_evaluation=false`. The suite confirmed finite negative and zero scores, request-order tie breaking, no winner when scores were unavailable, and null R² with finite MAE for singleton or constant comparison responses. |
| Registration and privacy | The tests checked the group and candidate summaries, model cards, and checksum of each private manifest. Public manifests and ZIP contents omitted fitted rows and split assignments. Authorized private downloads retained them. The model downloads matched the saved bytes. |
| Frontend | The current checkout's `node --test __tests__/workspace-selection.test.cjs` passed **1/1** in offline Chrome using locally installed dependencies via `NODE_PATH`. The panel displayed ranking metrics, distinct zero, negative and unavailable values, and legacy provenance warnings. Only owner/admin roles saw download links. Confirmation sent one approval PATCH, left the exploratory warning visible and issued no deployment request. |

## Required follow-up

The evidence and final Manuscript impact section in `P0_05_workspace_selection_IMPLEMENTATION_REPORT.md` match the observed behavior. The original brief and prior review both require `revision_app/reports/P0_05_workspace_selection_REPORT.md`. That path was absent at recheck. The dispatcher constructs its report path as `{tid}_REPORT.md`. Place the verified implementation report at the required path. The recheck found no source or test fix outstanding.

## Manuscript impact

The parent owns the v4 Methods edit in **Target Modeling Workspace**. Revise the sentence describing candidate-review metrics to identify the single scaffold-disjoint comparison partition, MCC for classification and R² for regression. State that reusing this partition for selection prevents an independent performance estimate for the chosen candidate and that deployment requires explicit approval. The fixture and report filename require no additional manuscript change.
