# P0-04 hosted Workspace check correction

## Cause and correction

The [dataset migration](../../scripts/migrations/20260912_target_modeling_datasets.sql#L4) defaults `dataset_version` to 1 and enforces uniqueness on `(workspace_target_id, dataset_version)`. Both inserts used the same synthetic target and omitted the version. This explains the second dataset POST returning HTTP 409 with PostgreSQL 23505. The [checker](../../deploy/huggingface/check_workspace.py) now uses version 1 for the conflicting record and version 2 for the valid dataset. Each run selects only its own dataset. A duplicate insert remains a failure.

Both staging runs require HTTP 202 from their own `/execute` endpoint, with the submitted run ID, queued status and `started: true`. The checker verifies the run and dataset IDs on every status read. Production continues to use the existing poller. The original cancellation, workspace, account and scoped bucket cleanup remain in the same `finally` block.

| Exit | Meaning |
| --- | --- |
| 0 | Both fixtures and all artifact, prediction and cleanup checks passed. |
| 2 | Inconclusive staging execution. An already-claimed response, an existing thread or a queue-only acknowledgment provides insufficient evidence. Retry with a fresh fixture. |
| 1 | Check failure. Examples include an unrelated HTTP 409, acceptance of the conflicting scaffold after a confirmed start, an incorrect rejection reason, or a manifest discrepancy. |

At `dbd08a8`, [Flask](../../backend/app.py#L2971) can acknowledge a queued job without starting a thread. Even a direct [thread start](../../backend/services/workspace_training_jobs.py) precedes the conditional database claim. The persisted run has no worker identity. A competing poller could still win after staging starts its thread. The earlier acceptance cannot be attributed to a specific worker from the reported evidence. The check keeps unexpected results after a confirmed start as failures.

## Local verification

Used the backend Python environment with `-I -B` and in-memory sources from `git show dbd08a8`. The harness mocked HTTP, the database, bucket, estimator, model bytes, filesystem writes and worker scoring. It exercised the committed input loader with a mock store, curation, split and sidecar logic, fitted-reference similarity and prediction row handling. No hosted calls, credentials, live queues, commits or deployment changes were involved.

- The negative fixture produced the dataset-specific record 1 error for expected `C1CCCCC1` and supplied `c1ccccc1`. The checker requires that mismatch and no artifact IDs.
- The valid fixture retained all ten parents in order. Seed 13 held out indices 0 and 1. Their maximum similarities were 0.75 and 0.428571 respectively. The other eight had similarity 1.0 and target identity `synthetic-qa`. The checker also verifies the registered and owner split metadata and all ten owner assignments. The mixed batch yielded three equivalent CCN parents and distinct blank, invalid and excluded errors.
- All 23 mocked scenarios gave their expected outcomes. Two covered success, five covered inconclusive dispatch on the first or second run, and sixteen covered failures in dispatch, run identity, insertion, training, artifact integrity or predictions. Each checked cleanup. Separate CLI checks verified exits 0, 1 and 2.
- In-memory compilation passed. The tracked Python file uses CRLF. Plain `git diff --check` flagged carriage returns on added lines. `git -c core.whitespace=cr-at-eol diff --check -- deploy/huggingface/check_workspace.py` passed with the existing line endings preserved.

Hosted verification remains outstanding. These checks establish fixture compatibility locally.

## Manuscript impact

n/a. The correction affects the hosted test fixture and its reporting only. No change to the Target Modeling Workspace methods or results is required.
