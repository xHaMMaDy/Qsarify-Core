<!-- saved from finalMessage by dispatcher -->

## Summary

The change fixes dataset-order dependence and the 10,000-reference cutoff. A fitted compound at position 10,001 scored 1.0 in an independent check.
One release-blocking case remains. A pooled neural network counted an early-stopping validation observation as fitted, allowing a target with zero observations used to update model weights to receive `IN_DOMAIN` at 1.0.
The worker’s reported backend suite result remains unconfirmed. Both pytest reruns stopped before collection because the sandbox had no writable temporary directory.

## Files changed

`revision_app/reports/P0_01_ad_reference_lineage__verify_REPORT.md` — verification report supplied through this final message for the dispatcher’s report-saving fallback. I made no direct file edits.

## Behaviour before → after

| Endpoint or UI | Before | After | Evidence |
|---|---|---|---|
| Workspace deployment prediction | Flask selected one associated dataset and the worker received at most 10,000 rows. | Flask loads the selected artifact’s registered sidecar. In the cutoff fixture, maximum similarity was 0.0 for the first 10,000 references and 1.0 with reference 10,001 included. | `git diff` of `backend/app.py`, worker request inspection, independent RDKit calculation |
| Pooled prediction | Vocabulary membership allowed prediction without a fitted count check. | The ten-compound fixture produced fitted counts A=6, B=0, C=2. A fitted C compound scored 1.0 for A. A route probe with a registered zero count returned `422 target_not_fitted` before inference. | Independent seed-13 scaffold split, RDKit calculation and Flask route probe |
| Pooled neural-network prediction | The artifact carried no per-target fitted count. | The manifest reported A=39, B=1. Weight updates used A=36, B=0. The resolver accepted B and the scorer returned 1.0 and `IN_DOMAIN`. | Production `train_workspace_dataset`, real `MLPClassifier`, observed scikit-learn split and in-memory artifact storage |
| Candidate AD summary | Both borderline observations counted as out of domain. | Held-out similarities of 0.3333 and 0.4375 yield borderline fraction 1.0 and out-of-domain fraction 0.0. The classification boundaries remain 0.30 and 0.50. | Independent RDKit calculation, previous fraction formula and current `similarity_status` |
| Manifest validation and download | Deployment did not require fitted membership. Public downloads served the metadata sidecar directly. | The prediction route returns `409 fitted_reference_unavailable` on loader failure. The public manifest and bundle paths omit `fitted_reference_rows`. | Isolated Flask route probe for 409 and source inspection for downloads |

## Commands run

- Ran scoped `git diff`, `git status --porcelain` and whitespace checks in both repositories. Both whitespace checks passed. Read the untracked fitted-reference test directly.
- Ran the backend venv’s `python -B -m pytest tests/test_workspace_fitted_reference.py -q -p no:cacheprovider` and `python -B -m pytest tests -q --tb=short --capture=sys -p no:cacheprovider` from `backend/`. Both stopped before collection. The current focused file defines nine cases after parametrization. The worker reported eight in its initial run and 318 passed, three skipped and three warnings in its full run.
- Ran in-memory Python checks using RDKit, `GroupShuffleSplit`, the production Workspace trainer and scorer, and the Flask prediction function. The route probe used fixture storage and inference. The neural-network probe fitted a real estimator.
- Ran `pnpm build` and `pnpm lint` from `frontend/`. Both exited 1 because `node_modules` and `next` were missing. Approval requests for a writable pytest temporary directory and an isolated `pnpm install --frozen-lockfile --ignore-scripts` failed with `approval request failed`.

## Checks

VERDICT: FAIL

`backend/services/workspace_training.py:348` constructs one reference set from the outer training indices before fitting any candidate. The neural-network estimator then reserves part of those rows for early stopping. In the 50-row probe, the scaffold split assigned 40 rows to training and 10 to testing. The estimator used 36 for weight updates and four for validation. Target B’s sole row was among those four. Its registered count of one bypassed the zero-support guard at `backend/app.py:2940`. The installed histogram gradient boosting implementation also enables internal early stopping above 10,000 training samples.

The fix belongs in candidate-specific reference construction. Preserve early stopping, distinguish optimization rows from validation-only rows, and use the optimization membership for fitted counts, fingerprints and candidate AD summaries. Add a regression test with B present only in early-stopping validation. It must verify B=0 in the saved manifest and HTTP 422 before inference. Cover histogram gradient boosting when automatic early stopping activates.

After the fix, the orchestrator should run these staging checks:

1. Run `python deploy/huggingface/check_workspace.py` against staging. For a disposable artifact, hash the raw owner manifest and compare it with the registered `manifest_sha256`. Check the model checksum separately.
2. Train the separate-target fixture from `test_fitted_references_ignore_dataset_order_conflicts_and_unrelated_targets` in both dataset orders. Compare fitted row IDs, confirm exclusion of held-out and conflicting parents and unrelated targets, and query a fitted compound through the hosted worker. Expect 1.0 in both runs.
3. Train the ten-compound pooled fixture and verify A=6, B=0, C=2. Submit the fitted C compound for A and B. Expect pooled similarity 1.0 for A and HTTP 422 for B. Repeat with the neural-network validation-only target fixture and verify that its owner manifest also records B=0.
4. Check a disposable legacy artifact for HTTP 409 and retraining guidance. Inspect both public download formats for absence of fitted rows, then remove the synthetic records and artifacts.

## Open issues

- The worker report contains a behaviour table but no separate “Numbers before → after” table. The cutoff, pooled counts, exact-match score, fractions and threshold claims matched the independent checks. The general claim of exact per-artifact fitted membership failed for the neural network.
- The worker report lists `DOTENV_DISABLED=1`. The installed `python-dotenv` checks `PYTHON_DOTENV_DISABLED=1`. Use the latter for the repeat run and record the command actually used.
- The reported implementation files fall within the original allowlist. Both worktrees contain other dirty paths. The shared working-tree status cannot establish which worker authored those changes. Hosted behavior and frontend build health remain unverified.

## Manuscript impact

- **Methods, Target Modeling Workspace.** The sentence “In the local Workspace implementation, each fitted artefact has a versioned, checksum-verified manifest of the observations used to fit it after scaffold partitioning” overstates the current implementation. Accurate interim wording is “The local Workspace manifest records the observations passed to the estimator after scaffold partitioning. For estimators that use internal early stopping, this includes observations reserved for validation, so the reported per-target counts can exceed the counts used to fit model parameters.” Revisit this sentence after the candidate-specific fix passes.
- **Results, Applicability-domain coverage.** The revised attribution to AD Predict is supported. The Workspace finding requires no change to the archived coverage values.
- **Discussion, pooled Workspace limitation.** The statement that the nearest reference may come from another target is supported. Until the fix is verified, add “For models using early stopping, a target represented only in the internal validation subset can currently receive a nonzero fitted count.” Changelog entry 135 should mark the exact-membership claim pending until the regression passes.