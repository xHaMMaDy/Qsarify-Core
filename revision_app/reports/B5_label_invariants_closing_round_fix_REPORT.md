## 1. Summary

Study training now checks raw observations across saved datasets. Both task types exclude CCO and report one conflict covering three observations.
Study regression preserves every finite explicit pIC50 response in either input order. Each response enters features separately.
Conflict exclusions also remove standalone pIC50 values for the same owning target and canonical compound. In the test fixture, OCC at 5.5 is excluded and CCN at 6.0 survives.
The backend suite passed 291 tests. Staging verification and the standalone frontend build are pending.

## 2. Files changed

- `backend/services/activity_curation.py` records finite pIC50 values with explicit source observations and identifies conflicting target–compound groups.
- `backend/services/dataset_curation.py` applies those exclusions to standalone responses and exposes the retained regression responses.
- `backend/services/workspace_preparation.py` builds regression features for each retained response.
- `backend/services/workspace_training_jobs.py` prefers raw observations for cross-dataset agreement, supports the curated-only fallback, and uses the same regression responses as preparation.
- `backend/tests/test_workspace_training_jobs.py` covers saved curation outputs, row order, the legacy fallback, and same-target standalone exclusions.
- `backend/experiments/b1-activity-qualifiers/RESULTS.md` updates the Study route matrix and lists the pooled label transitions.
- `backend/experiments/b1-activity-qualifiers/PROPOSED_TEXT.md` updates the proposed Study Methods wording.
- `revision_app/reports/B5_label_invariants_closing_round_fix_REPORT.md` records the fixes, verification, and staging procedure.

## 3. Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| Study training using two saved datasets | Training used the already filtered copy of the explicit-class dataset. The measured CCO from the other dataset could reach training. | Both task types exclude CCO and record one conflict covering three source observations. The local regression run reaches `ready_for_review` with one training record and one test record. The two controls have pIC50 alone, so the classification run persists the audit and fails for lack of class labels. | `test_study_training_rechecks_raw_observations_from_two_saved_datasets` |
| Study curate → prepare → train with agreeing classes | The representative row could determine which pIC50 reached regression. | Both row orders retain 6.25 and the unrelated 6.0. When both explicit observations have finite values, both orders also retain 6.75. Preparation and training use each finite value as a separate response. Older curated-only records can still supply their saved values. | `test_study_regression_preserves_each_agreeing_finite_response_in_either_order`, `test_study_regression_uses_curated_only_legacy_response` |
| Study curate → prepare → train with a conflicting group and a standalone response | OCC at pIC50 5.5 could survive after the CCO/OCC group was excluded. | The owning target's whole CCO/OCC group is excluded before features. CCN at 6.0 survives. The conflict counts the two observations that supplied labels. | `test_study_regression_conflict_is_excluded_before_preparation_and_training` |

**Archived pooled numbers before → after**

| Measure | Count |
|---|---:|
| Target–compound groups | 31,193 → 30,359 |
| Active → Inactive | 1,011 |
| Active → Excluded | 646 |
| Inactive → Excluded | 188 |
| Total exclusions | 834 |

## 4. Commands run

- From `backend/`, `python -m pytest tests -q` passed **291 tests**, with three scikit-learn convergence warnings. The run disabled dotenv loading and bytecode writes and set `LOKY_MAX_CPU_COUNT=1`. Before the fix, the six targeted regression cases reproduced the failures.
- `python -B backend/tests/run_workspace_curation_proxy.py` passed **3** tests. From `frontend/`, `python -B app/DataCollection/test_collection_csv.py` passed **4** and `node app/DataCollection/test_collection_stream.mjs` passed **3**.
- `python -B backend/experiments/reconcile_activity_labels.py` with the three archived inputs and temporary output matched the input hashes, reconstructed pooled CSV digest, and pooled, ChEMBL training, and BindingDB reconciliation tables. The run used the archived package versions. The model evaluations were left at their archived results.
- `pnpm lint` and `pnpm exec tsc --noEmit --incremental false` passed in temporary frontend copies without project environment files.
- `pnpm build` first hit a Windows cross-drive dependency-resolution error. In the temporary copy that needed dependencies, `pnpm install --frozen-lockfile --ignore-scripts` succeeded. The second build compiled successfully and stopped at the lint and type-check worker with `spawn EPERM`.
- `git diff --check` passed for the changed implementation, tests, and experiment notes.

## 5. Checks

Local tests saved each dataset's Flask curation response as `curated_records` in a fake store before selecting both dataset IDs. The regression check ran the actual random-forest training job against that store. The row-order tests exercised preparation from saved curation output and training from both raw and curated-only records.

**Staging procedure for the orchestrator**

1. In a disposable signed-in Study, use `POST /api/target-intelligence/workspaces/{workspaceId}/datasets` to save two datasets under the same owning target. A contains Active CCO, Inactive OCC, and CCN at pIC50 6.0. B contains CCO at `= 100 nM` and benzene at pIC50 6.5. POST each dataset's `/curate` and `/prepare` routes, with `task_type=regression` for preparation. Under the same workspace, POST `training-runs` with both `dataset_ids`, `confirm_training=true`, `task_type=regression`, `architecture=separate_models`, and `model_names=["random_forest"]`. POST `training-runs/{runId}/execute` and poll `GET training-runs/{runId}`. Expect `ready_for_review`, `conflicting_duplicate_groups=1` and `conflicting_duplicate_rows=3` under `result_summary.activity_curation`, and one record in each partition.
2. Save two dataset versions containing Active CCO, Active OCC at pIC50 6.25, and CCN at pIC50 6.0. Reverse the CCO and OCC rows in the second version. Curate and prepare each for regression. Expect `label_counts` of `{"6.0":1,"6.25":1}` in both versions. Repeat with CCO at pIC50 6.75 and expect all three values in both versions. Separately, curate and prepare measured CCO at `= 100 nM`, explicit Inactive OCC, standalone OCC at pIC50 5.5, and CCN at pIC50 6.0. Expect `{"6.0":1}`. Remove the disposable Study and its artifacts.
3. POST CSV and XLSX files to `/api/training/upload`, one at a time, with columns `smiles,protein_id,standard_value,standard_relation` and rows `CCO,NA,25,=`, `OCC,NULL,20000,=`, and `CCN,NA,25,=`. Verify the literal IDs in preview. Call `/api/training/process-data` with fingerprints enabled and repeat with `use_one_hot=true` and `one_hot_column=protein_id`. Expect three feature rows and zero conflicts in each case.
4. Intercept `/DataCollection/results?*` in the staging browser and replay the synthetic result with CCO at `= 750 nM`, explicit Active OCC, and unrelated explicit Active CCN, initially curated at 10,000 nM. Download the CSV and reimport with `prepare_benchmark_frame` at 500 nM. Expect only CCN and one two-observation conflict. For JSON, round-trip an explicit CCO/OCC group with source activity IDs 17 and 18, then add the 750 nM measurement for the same target and reimport at 500 nM. Expect one three-observation conflict.

## 6. Open issues

- The standalone build stopped at Windows `spawn EPERM`. The deployment and hosted checks remain with the orchestrator.
- Hosted Excel support remains unverified. The web Dockerfile uses `backend/requirements-lock.txt`, which omits `openpyxl` and `xlrd`.
- A legacy curated-only dataset can supply the pIC50 values still present in its saved records. Recovering values lost by earlier curation requires the original observations.

## 7. Manuscript impact

| Section and affected sentence | Proposed wording |
|---|---|
| `02_implementation_methods.md`, **Target Modeling Workspace**. The paragraph containing “Candidate review includes task-specific metrics and applicability-domain summaries” omits how selected datasets supply labels and responses. | Add before that sentence. “Study training checks agreement among raw measured and explicit class observations across selected datasets by owning target and canonical SMILES, with a curated-record fallback for older datasets. Conflicts exclude the entire target–compound group before feature generation, including standalone pIC50 values. Run summaries report the conflicting groups and their source observation counts. Regression preparation and training use each retained explicit pIC50 as a separate response.” |
| `02_implementation_methods.md`, **Bioactivity Collection and Chemical Curation**. “The workspace preserves raw records and stores curated versions with exclusion summaries.” The sentence omits the evidence saved in curated records. | Add “Curated records preserve source measurements and individual explicit class observations, including their finite pIC50 values. CSV and JSON reimport use the stored evidence to check agreement.” |
| Same subsection. “The median measurement is calculated before labelling activities of at most 10,000 nM as Active.” | Replace with “At the 10,000 nM benchmark cutoff, lower bounds at or above the cutoff supported Inactive, and upper bounds at or below the cutoff supported Active. Groups with conflicting or exclusively inconclusive evidence were excluded. Only point measurements contributed to the median.” |
| `02_implementation_methods.md`, **ModelBench and Machine Learning Methods**. “ModelBench previews and validates uploaded CSV or Excel tables with required columns `smiles` and `bioactivity_class`, using Active and Inactive as labels.” | Replace with “ModelBench accepts CSV tables containing SMILES and either measured activities or explicit Active and Inactive labels. It preserves target identifiers as text. Measured and mixed uploads check agreement by target and canonical SMILES before feature generation. Class-only uploads use the supplied labels.” Include Excel once staging confirms support. |
| `03_results.md`, **pooled case study**. “Median aggregation by target and compound yielded 31,193 records for modelling, comprising 24,560 active and 6,633 inactive records.” | Replace with “Qualifier-aware aggregation retained 30,359 target–compound groups, comprising 22,903 Active and 7,456 Inactive groups.” |
