# B5_label_invariants_closing_round: close the label-integrity work against a stated matrix

## Why this task exists

Task B1 and three follow-up rounds fixed the label-integrity defects the referees found. Each cross-check then audited the whole input surface again and found a narrower path, because the original brief said "every route" without listing the routes. This task closes the work against an explicit matrix instead of an open-ended standard.

Read, in order: `revision_app/reports/B1_activity_qualifiers_and_aggregation_fix_fix_fix__verify_REPORT.md` (the four items below come from it), then the three earlier cross-check reports for context. All B1, B2 and B4 work is committed; `git log` shows it.

## What to do

### Part 1: the four outstanding items

1. **`backend/services/workspace_training_jobs.py:152`.** `class_only_records=prepared if classification else ()` omits opposing explicit evidence during regression. Apply the same group exclusions Study curation uses, while keeping standalone finite pIC50 controls. The fixture must produce only `[6.0]` in both preparation and training, with one two-observation conflict.
2. **`backend/services/activity_curation.py:255`.** The `if not measurements` branch exports only a representative row. Preserve every explicit source observation and identify class-only exported rows unambiguously on reimport. Test the actual browser CSV with the unrelated CCN control, and the JSON export with two distinct explicit activity identifiers. A missing measurement in a genuinely measured row must still count as missing.
3. **`backend/app.py:1512`, `:1514`, `:3322`.** The pandas readers apply default missing-value parsing to target identifiers even with `dtype=str`, so a target literally named `NA` or `NULL` becomes a missing value. Preserve literal identifier text at initial import and at CSV reread, while keeping missing-value handling for measurement columns. The `NA`/`NULL` fixture must retain all three rows and report zero conflicts.
4. **`backend/experiments/b1-activity-qualifiers/PROPOSED_TEXT.md`.** An independent class-only upload containing Active CCO, Inactive `OCC` and Active CCN produced three feature rows and no activity audit. Narrow the sentence "Groups with opposing labels are excluded" to name the input paths where that rule actually applies.

### Part 2: the invariant matrix (the deliverable that closes this work)

Fill this table in your report. Rows are the input routes; columns are the invariants. Each cell holds either the name of a test that proves it, or `out of scope` with one sentence saying why.

Input routes: direct Flask collection stream; browser Data Collection export; background workspace collection; Study curate then prepare; Study training (classification); Study training (regression); ModelBench measured upload; ModelBench class-only upload; ModelBench mixed two-file upload; offline benchmark reimport.

Invariants:

- **I1** A censored measurement (`>` or `>=`) at or above the cutoff never yields an Active label.
- **I2** A missing, non-finite or non-positive measurement never yields a negative training example.
- **I3** Opposing labels for the same target and the same canonical structure never both reach feature generation.
- **I4** Measurements of different endpoint types are never combined into one value.
- **I5** A dataset's saved cutoff is honoured wherever that dataset is reused.

Where a cell has no test yet, write the test. Where an invariant genuinely does not apply to a route, say so plainly: a documented, deliberate gap is an acceptable answer and a silent one is not.

## Constraints

- Edit only: `backend/app.py`, `backend/services/activity_curation.py`, `backend/services/dataset_curation.py`, `backend/services/workspace_training_jobs.py`, `backend/services/workspace_preparation.py`, `backend/tests/`, `backend/experiments/b1-activity-qualifiers/`, and your report.
- Do not touch `backend/services/target_intelligence.py`, `backend/tests/test_target_intelligence*.py`, `docs/target-intelligence/`, `frontend/components/` or `backend/experiments/b3-deterministic-ranking/`: another worker holds them.
- Do not touch `frontend/app/DataCollection/`.
- Run `python -m pytest tests -q` from `backend/`. The orchestrator measured 262 passing before this task.
- The scientific tables are settled: four independent reproductions matched the same source hashes and the same counts (pooled 31,193 → 30,359 groups, 1,011 Active to Inactive, 834 excluded). Do not re-run those evaluations unless one of your fixes changes a retained row or a label in the pooled, target-specific or BindingDB inputs. If it does, say which fix caused it and report the new numbers in the same before-and-after form.

## Fallback

If reconciling mixed measured and class-only evidence on one route cannot be made to satisfy I3 cleanly, reject that mixed input with a clear error instead of reconciling it, and record the choice in the matrix. A refusal a user can understand beats a silent reconciliation.

## Report

The usual contract sections, plus the invariant matrix from Part 2, and **Manuscript impact** for any behaviour the manuscript describes.
