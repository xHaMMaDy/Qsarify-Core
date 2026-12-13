Follow-up to P0_02_workspace_curation in revision_app/reports. Change only backend/services/workspace_prediction.py, backend/tests/test_workspace_prediction.py and revision_app/reports/P0_02_workspace_curation_fix_REPORT.md. Reject bad responses with RuntimeError, exercise non-finite and boolean controls and keep legitimate nullable outputs working. Follow the original test environment. No commits, deployment, delegates, manuscript or queue changes. Finish the report with Manuscript impact.

VERDICT: PASS WITH FIXES

The facade accepts contradictory worker scores. A mocked worker returned prediction Active with prediction_value 0, probability_active 2.0 and confidence -1. Regression can also return a prediction different from its numeric value. Require classification label and binary value agreement, finite probabilities and confidence in [0, 1] when supplied, and matching finite regression values. Add tests for each case in backend/tests/test_workspace_prediction.py.
