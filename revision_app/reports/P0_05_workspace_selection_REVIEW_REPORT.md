# P0-05 Workspace candidate selection review

**Verdict — PASS WITH FIXES**

The reviewed implementation reports exploratory model selection accurately. One new download test interferes with existing public-manifest tests. The implementation report required by the brief was also missing at review time.

Reviewed the uncommitted changes against application HEAD `dbd08a8` on 13 December 2026. Reviewer model was `gpt-6.2-astra`. The recorded implementation assignment was `gpt-6.3-astra`.

## Findings and required fixes

1. **Isolate the download test’s rate-limit counters.** In `backend/tests/test_workspace_selection.py:211`, the three parametrizations of `test_selection_download_scope` make repeated calls to decorated endpoints using the same test-client identity. Running the selection module immediately before the public-artifacts module produced 17 passes and three failures. HTTP 429 prevented the existing complete, absent and incomplete registration tests from checking the response payloads. The selection module passed 14/14 alone, and the public-artifacts module passed 6/6 alone. An in-memory pytest fixture that called `qsarify_app.limiter.reset()` before and in a `finally` block after each new download case made the same pair pass 20/20. Apply that fixture to the new download test and rerun both modules together with the normal limiter enabled.
2. **Supply the implementation report required by the brief.** At review time the only P0-05 report present was `P0_05_workspace_selection_analysis_REPORT.md`, which describes pre-implementation behavior. Create `revision_app/reports/P0_05_workspace_selection_REPORT.md` with the implemented behavior, test evidence and a final Manuscript impact section. The analysis reports forced-zero R² for constant and singleton comparisons. The reviewed implementation now returns null for both.

## Behavioral evidence

| Question | Observed behavior |
|---|---|
| What do the scores measure? | Each group records the exploratory role, maximization criterion, comparison count, split details and `independent_evaluation=false`. The comparison partition retains its existing ledger code. Changing only comparison responses changed the winning family in all four combinations of task and architecture, with training membership and predictions fixed. |
| Which candidates rank? | Classifiers maximize MCC and regressors maximize R². Negative finite values and zero remain eligible. Tied maxima follow deduplicated request order. A sole scored family can be listed first. Nonfinite scores are excluded. Singleton and constant comparison responses yield null R² with a reason and preserve MAE. When all criteria are unavailable the group has no winner or tied leaders. |
| What survives registration? | Per-group summaries, individual candidates, registered manifests, checksum-verified private sidecars and model cards carry the comparison provenance. Model cards also carry group tie information. Both-architecture runs retain separate group results. A legacy summary with no selection metadata preserves its original metric. |
| Who can download what? | Synthetic fixtures exercised model, manifest and ZIP downloads. Public manifests contained the summary, while authorized private manifests contained the fitted-reference rows and split ledger. Model bytes matched the saved artifact. Existing tests passed for each registration fallback in isolation. |
| What does the reviewer see? | The offline Chromium test rendered the actual panel. MCC or R² appeared first, nested values were legible, and zero, negative and unavailable values were distinct. Older and partial records displayed the provenance warning. The exploratory warning persisted after approval. Only owner/admin roles saw download links. |
| Does ranking trigger release? | Durable runs registered candidates as `ready_for_review`. Rendering and opening the confirmation dialog produced only the artifact GET. Confirming approval sent one PATCH with the chosen artifact ID. No deployment request occurred. |

## Checks

- Used `backend/.venv/Scripts/python.exe -B -m pytest -q -p no:cacheprovider` with dotenv disabled, zero queue workers, a blank worker URL and the four thread limits set to one as specified in the brief.
- The existing training, training-jobs, training-worker, public-artifacts, fitted-reference and prediction modules passed **133/133** together. Adding the selection module first produced **144 passed, 3 failed**. The two-module reproduction and fixture experiment above isolate the cause.
- `node --test __tests__/workspace-selection.test.cjs` passed **1/1** with installed Chrome and local dependencies supplied through `NODE_PATH`. Project TypeScript (`tsc --noEmit --incremental false`) and direct ESLint on the panel and its test both exited zero in a temporary source copy using the same local dependencies.
- All checks used local synthetic data. The review covered the five requested source and test files, the brief, and the available analysis report. The review report is the only project file written by the reviewer.

## Manuscript impact

In the v4 Methods subsection **Target Modeling Workspace**, expand the sentence about candidate-review metrics. Suggested wording: “Within each target-specific or pooled run, the Workspace ranks candidates on one scaffold-disjoint comparison partition by Matthews correlation coefficient for classification or R² for regression. Because the same observations guide selection, these scores cannot independently estimate the selected model’s performance. Deployment requires explicit approval.” The test-isolation fix has no additional manuscript impact.
