# P0-01 candidate membership

The first review failed because a target present only in internal validation received a positive fitted count. The corrected v2 sidecar and candidate summaries both use the optimization subset. The MLP split is reproduced from the estimator RNG immediately after weight initialization. Histogram boosting uses the internal split seed when validation is active. Both depend on scikit-learn 1.8.0 internals. Recheck these tests with any dependency upgrade. Models without compatible membership require retraining and redeployment.

## Numbers before and after

| Probe | Outer partition | Fitted reference |
|---|---|---|
| Pooled MLP | A 19, B 1 | A 18, B 0. B returned 422 before inference |
| Logistic regression | A 19, B 1 | A 19, B 1 |
| Automatic histogram boosting | 10,000 and 10,001 | 10,000 and 9,000 respectively |

## Checks

The T3 implementation worker resumed from the saved Fleet diff after a capacity interruption. The worker reported 12 focused passes. From backend the parent ran .venv/Scripts/python.exe -B -m pytest tests -q --tb=short -p no:cacheprovider with PYTHON_DOTENV_DISABLED=1, QSARIFY_QUEUE_WORKERS=0, blank QSARIFY_MODEL_WORKER_URL, and LOKY_MAX_CPU_COUNT, OMP_NUM_THREADS, OPENBLAS_NUM_THREADS and MKL_NUM_THREADS set to 1. Result was 321 passed, 3 skipped and 3 convergence warnings. The hosted smoke test now checks the model and sidecar digests and the ten-query fixture. Its synthetic panel uses distinct fingerprints because different structures may have identical Morgan bits. No live result is claimed here.

## Manuscript impact

Methods, Target Modeling Workspace now states “This set excludes observations reserved solely for internal early-stopping validation.” Results attributes the bundled analysis to AD Predict. Discussion retains the distinction between pooled chemical similarity and target-specific reliability.
