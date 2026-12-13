## Summary

P0-01 ties Workspace applicability-domain similarity to the exact rows fitted by the selected model artefact.
A versioned manifest stores fitted row IDs, curated parents, target identities, scaffold assignments and the ordered features.
Prediction reports reference scope and fitted target counts. A pooled target with zero fitted observations returns HTTP 422.
The v4 manuscript describes the local implementation. Hosted verification remains pending.

## Files changed

| Path | Change |
|---|---|
| `backend/services/workspace_training.py` | Saves and verifies fitted-reference membership and computes fitted-only Tanimoto similarity. Separates borderline and out-of-domain fractions in candidate summaries. |
| `backend/app.py` | Verifies the manifest at deployment and prediction, scores similarity in Flask and returns fitted target counts. Public downloads provide manifest metadata. |
| `backend/tests/test_workspace_fitted_reference.py` | Tests artefact membership and prediction through the Flask route, including row 10,001, pooled scope and fail-closed responses. |
| `backend/tests/test_workspace_training_jobs.py` | Verifies that the durable training job registers the digest and summary used to load its fitted references. |
| `backend/tests/test_workspace_public_artifacts.py` | Verifies that public manifest and bundle downloads omit individual fitted records. |
| `manuscript/02_implementation_methods.md` | Adds the fitted-reference, target-support, download and migration methods to the v4 paper. |
| `manuscript/03_results.md` | Attributes the target-reference description in Applicability-domain coverage to AD Predict. |
| `manuscript/04_discussion_conclusion.md` | Adds the limitation on interpreting pooled Workspace similarity as target-specific evidence. |
| `CHANGELOG_v4.md` | Adds entry 135 with the defect, evidence and completed manuscript impact. |
| `revision_app/reports/P0_01_ad_reference_lineage_REPORT.md` | Records the local verification and staging steps. |

## Behaviour before → after

| Endpoint or UI | Before | After | Evidence |
|---|---|---|---|
| Workspace training and candidate review | The artefact recorded split counts and a feature schema. The out-of-domain fraction also counted borderline compounds. | The sidecar records the exact fitted rows in fit order, with the split seed, ordered descriptors and target vocabulary, and packed fingerprints. The registry stores the sidecar SHA-256 and summary. Candidate AD reports separate fractions for borderline and out-of-domain observations. | `test_training_job_persists_progress_and_artifact_ids`, `test_candidate_domain_distinguishes_borderline_from_out_of_domain` |
| Workspace deployment prediction | The route retrieved one associated dataset. Dataset order could change membership, and the worker request capped it at 10,000 rows. | Prediction verifies the sidecar against the selected artefact and scores all its fitted fingerprints. An exact fit scores 1.0, including at position 10,001. Held-out compounds, conflicting labels and unrelated targets do not become references. | `test_fitted_references_ignore_dataset_order_conflicts_and_unrelated_targets`, `test_fitted_reference_after_position_10000_is_scored` |
| Separate and pooled target scope | A separate model could echo an unrelated requested target. A pooled model accepted vocabulary members without fitted observations. | A separate model uses its own target or rejects an unrelated request. A pooled model reports pooled chemical similarity and fitted target counts, including zeros. A zero-fit request returns `422 target_not_fitted` before inference. | `test_fitted_references_ignore_dataset_order_conflicts_and_unrelated_targets`, `test_pooled_counts_identify_zero_fit_and_separate_from_chemical_similarity` |
| Workspace deployment validation and prediction | Neither required an artefact-owned fitted reference set. | Both return `409 fitted_reference_unavailable` for a missing or incompatible manifest. The legacy response directs the owner to retrain and redeploy. | `test_deployment_validation_requires_fitted_reference_manifest`, `test_missing_or_incompatible_fitted_reference_fails_closed` |
| Public Workspace artifact download | The manifest download and bundle exposed the existing model metadata sidecar. | Public manifests and bundles expose metadata. Fitted rows are available through the owner or administrator download path. | `test_public_downloads_omit_fitted_records`, owner download route inspection |

## Commands run

| Command | Result |
|---|---|
| From `backend/`, `./.venv/Scripts/python.exe -B -m pytest tests/test_workspace_fitted_reference.py -q -p no:cacheprovider` | Initial focused run passed all 8 cases. The full suite also included the subsequently added deployment validation and public download tests. |
| From `backend/`, `./.venv/Scripts/python.exe -B -m pytest tests -q --tb=short` with `LOKY_MAX_CPU_COUNT=1`, `DOTENV_DISABLED=1`, a blank `QSARIFY_MODEL_WORKER_URL` and `QSARIFY_QUEUE_WORKERS=0` | **318 passed, 3 skipped, 3 warnings in 37.62 seconds.** The warnings were scikit-learn convergence warnings from the anonymous ModelBench test. Earlier root-directory invocations failed to collect imports. The unrestricted in-sandbox run reported 8 failures, including Windows worker-pipe access errors. The approval system did not grant the request to rerun outside the sandbox. |
| From a temporary frontend copy excluding environment files, `pnpm install --frozen-lockfile --ignore-scripts` with fetch retries disabled, then an online retry | The initial install found a missing offline tarball. The online retry received a registry connection refusal. The approval system did not grant the request to install outside the sandbox. |
| From that temporary frontend copy, `pnpm build` and `pnpm lint` | Both exited with code 1 because the incomplete install left the `next` executable unavailable. |
| `git diff --check -- backend` and the manuscript repository’s `git -c core.whitespace=cr-at-eol diff --check -- manuscript CHANGELOG_v4.md` | Passed. |

## Checks

- Traced durable training from joint curation and target grouping through scaffold partitioning and estimator fitting to the per-artefact sidecar and registry metadata. The digest binds the ordered fitted entries to the registered model checksum. The stored fingerprint was checked against independently generated RDKit bits.
- Verified the Flask deployment and prediction paths with fixture stores and the local isolated worker. Classification results and ordered invalid-input errors used the existing worker. Reference calculation used the fitted manifest. The prediction thresholds remain 0.30 and 0.50. The bundled AD Predict contract passed in the full suite.
- Run `python deploy/huggingface/check_workspace.py` on staging as the orchestrator. Confirm the synthetic training run reaches `ready_for_review`, approval and deployment succeed, and a prediction completes through the hosted model worker. Download the owner manifest at `/api/target-intelligence/workspaces/{workspaceId}/artifacts/{artifactId}/download?kind=manifest`. Verify its SHA-256 against the registry, its model checksum against the model file, and its fitted row count against `training_records`.
- For the staging scientific check, create two synthetic datasets for target A with `C1CCCCC1` and `CC1CCCCC1` in one scaffold group and `c1ccccc1` and `Cc1ccccc1` in the other. Assign one Active and one Inactive label in each scaffold. Add opposing labels for `CCN` and `CC[NH3+].[Cl-]` across the two datasets. For target B, use `C1CC1` and `CC1CC1` in one scaffold group and `C1CCC1` and `CC1CCC1` in the other, again with one Active and one Inactive label per group. Train separate models from the three datasets and deploy the target A artefact. POST the fitted, held-out, conflicting and unrelated SMILES to `/api/target-intelligence/workspaces/{workspaceId}/deployments/{deploymentId}/predict`. Check fitted similarity 1.0, absence of held-out, conflicting and unrelated parents in the owner manifest, and `target_specific` scope with target A counts only. Repeat with the sources supplied in reverse order.
- For the staging pooled check, use the ten compounds in `test_pooled_counts_identify_zero_fit_and_separate_from_chemical_similarity`, with three distinct synthetic target keys and the same scaffold groups. Confirm the downloaded manifest has fitted counts equivalent to A=6, B=0 and C=2. Predict a fitted C compound for A and verify pooled scope and similarity 1.0. Submit it for B and check `422 target_not_fitted`. With disposable fixtures, verify `409 fitted_reference_unavailable` for a pre-change artefact or a missing sidecar, and check that enabled public manifest and bundle downloads contain no `fitted_reference_rows`. Remove staging fixtures and artefacts after the checks.

## Open issues

- Existing Workspace artefacts without a fitted-reference manifest require retraining and redeployment. If a compatible sidecar became unavailable, restoring the registered bytes can recover the artefact.
- Pooled similarity measures proximity across all fitted targets. The authenticated Model Playground currently renders the score and status. The API carries fitted counts and reference scope.
- The large-membership local test used a fixed split and a lightweight estimator to exercise the 10,001st fitted row. Hosted latency and the mounted sidecar path still need staging verification. Frontend build and lint remain unverified because the locked dependencies could not be installed.

## Manuscript impact

- **Methods, Target Modeling Workspace.** Added the fitting, scoring, download and migration contract after the existing deployment and ownership description. Final wording follows.

> In the local Workspace implementation, each fitted artefact has a versioned, checksum-verified manifest of the observations used to fit it after scaffold partitioning. The manifest records fitted row identifiers, curated parent SMILES, target identities, scaffold assignments, and the ordered feature representation. The full manifest is available through the owner or administrator download path. Public downloads contain the manifest summary without the individual fitted records. Workspace prediction uses the saved fitted Morgan fingerprints for maximum Tanimoto similarity. Separate models use the fitted references for their own target. Pooled models use the combined fitted reference set and report the number of fitted observations for each target. Requests for a pooled target with zero fitted observations are rejected. Candidate applicability-domain summaries report separate borderline and out-of-domain fractions. Workspace prediction requires a compatible fitted-reference manifest. Models fitted before that manifest was introduced require retraining and redeployment.

- **Results, Applicability-domain coverage.** Replaced the opening sentence that referred generally to “The prediction service.” Final wording follows.

> AD Predict uses the maximum Tanimoto similarity between a compound's Morgan fingerprint and the requested target's training references when available.

- **Discussion, pooled case study and AD limitations.** Added the Workspace limitation after the discussion of similarity and prediction error. Final wording follows.

> For pooled Workspace models, the nearest reference may come from a different target. The pooled similarity flag therefore describes coverage of the combined fitted chemistry. Target-specific reliability would require separate evaluation.

**Status — PASS WITH FIXES.** The Workspace implementation and backend suite passed locally. Frontend and hosted verification remain open.
