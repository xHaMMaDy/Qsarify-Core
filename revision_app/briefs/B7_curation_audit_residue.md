# B7_curation_audit_residue: two known gaps left open when the label series was closed

## Status: queued, not urgent, and tracked deliberately

The label-integrity series (B1, B5, B6 and their follow-ups) is committed and closed. 310 backend tests pass, the frontend builds and lints clean. The cross-check of the closing round found the two gaps below. The orchestrator judged them narrow enough to track rather than keep the series open: neither changes the datasets or the metrics the manuscript reports, and both were found with hand-built saved groups rather than data the application produces today. They are real, so they are written down instead of forgotten.

Source: `revision_app/reports/B6_label_field_overload_fix__verify_REPORT.md`.

## The two gaps

1. **A stored alias is not validated against a nested response when a measurement is present.** In `backend/services/activity_curation.py:151`, `if class_only_envelope else []` drops nested responses from validation whenever the group also holds a measurement. The cross-check built a group by ordinary curation with CCO measured at `< 100 nM` (a bound, so no point estimate) and an explicit Active OCC observation at `pIC50 = 6.25`, then added an outer `label = 8.5` to the saved group. That should raise a pIC50 conflict. Curation, preparation, raw training, curated-only training and offline reimport all accepted it.
   - Validate the alias against the applicable stored responses in mixed groups, before removing it or counting a conversion.
   - Add the fixture in both input orders.
2. **A rejected measurement list is counted as one observation.** In `backend/services/activity_curation.py:311`, `input_observations += 1` runs when a list contains an invalid member, so the code leaves before counting the list or its accompanying class evidence. With `activity_measurements=[{"standard_value":100,"standard_relation":"="}, null]` plus one explicit Active class observation, and one valid Inactive CCN control, preparation counted one exclusion.
   - Count the entries of both parseable source lists before validating their members.
   - Expected: four input observations, three exclusions, one prepared CCN.

This is an audit-count defect: the numbers a user reads under "excluded" can understate what was dropped. It does not change which rows are excluded, so it does not change a training set or a reported metric.

## Constraints

- Edit only: `backend/services/activity_curation.py`, `backend/services/workspace_preparation.py`, `backend/tests/`, `backend/experiments/b1-activity-qualifiers/`, and your report.
- Run `python -m pytest tests -q` from `backend/`. 310 passed before this task; none may regress.
- Run every new test in both input orders. Order dependence is the defect class this series exists to remove.
- Settled, do not re-derive: pooled 31,193 → 30,359 groups, 22,903 Active, 7,456 Inactive, 1,011 Active-to-Inactive, 834 exclusions of which 342 are conflicting-evidence groups. The authors approved the two curation rules; do not change them.
- If either gap turns out to be unreachable through any route a user can actually drive, say so with the evidence and close it as such instead of adding code.

## Report

The usual contract sections. In **Manuscript impact**, say whether the corrected exclusion counts change any number the manuscript or the reproducibility map states; the orchestrator expects not, and wants that confirmed rather than assumed.
