## 1. Summary

ModelBench now reconciles mixed uploads for protein `123` before feature generation and preserves leading zeros in distinct IDs.
Study curation and training group by the owning target, retain valid regression controls, and record conflicts found across datasets.
Reimport applies the cutoff to preserved measured and explicit class evidence. All archived reconciliation results matched.

## 2. Files changed

- `backend/app.py` reads upload target IDs as text on both passes and accepts the owning Study target for curation.
- `backend/services/activity_curation.py` normalizes target grouping keys and preserves both measured provenance and explicit class evidence.
- `backend/services/dataset_curation.py` applies the owning Study target and retains structurally valid standalone pIC50 records in mixed datasets.
- `backend/services/workspace_preparation.py` applies the owning Study target when reassessing activity evidence during preparation.
- `backend/services/workspace_training_jobs.py` groups by the owning Study target and saves the combined exclusion audit in the run summary.
- `backend/tests/test_activity_curation.py` covers numeric grouping and reimport from curated records and CSV.
- `backend/tests/test_qsarify_contracts.py` covers mixed CSV and XLSX uploads, leading zeros, and mixed regression preparation.
- `backend/tests/test_workspace_training_jobs.py` checks curation and training agreement and audit persistence on successful and fully excluded runs.
- `frontend/app/api/target-intelligence/workspaces/[workspaceId]/datasets/[datasetId]/curate/route.ts` forwards the dataset’s owning target to Flask.
- `frontend/app/api/target-intelligence/workspaces/[workspaceId]/datasets/[datasetId]/curate/route.test.cjs` tests saved cutoffs, owning targets and regression controls through both Study routes.
- `backend/experiments/b1-activity-qualifiers/RESULTS.md` records the application fixtures and reconciliation rerun.
- `backend/experiments/b1-activity-qualifiers/PROPOSED_TEXT.md` updates the proposed application methods wording.
- `revision_app/reports/B1_activity_qualifiers_and_aggregation_fix_fix_fix_REPORT.md` records the fixes and verification.

## 3. Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| ModelBench upload → process data | Pandas inferred numeric and text values for the same `123` ID in separate files. Both CCO labels reached feature generation. | One conflict covers two observations. Only Active CCN reaches feature generation. `00123` and `123` remain distinct with encoding on or off. | `test_modelbench_mixed_upload_reconciles_numeric_protein_id` and `test_modelbench_groups_canonical_structure_within_protein` |
| Study curate → prepare → training | Curation kept opposing CCO labels when only the measured row carried a UniProt ID. Training removed them later. | Curation records one two-observation conflict. The prepare response carries that audit and counts only Active CCN. The training loader retains the same CCN and reports one conflict from the raw inputs. | Loopback proxy and `test_study_curation_preparation_and_training_group_by_owning_target` |
| Study training-run status | Conflicts discovered only after datasets were combined were discarded from the audit. | `result_summary.activity_curation` records the excluded group and both observations, including when all groups are excluded and the run fails. | `test_training_reconciles_mixed_evidence_across_datasets` |
| Study regression curate → prepare | A standalone CCN pIC50 was discarded when measured CCO was present. | Preparation returns one row at pIC50 6.0 and one at 7.0. | Loopback proxy and `test_study_curation_preserves_pic50_control_for_regression` |
| Curated-record reimport | The export could drop the explicit class or an inconclusive measurement. | Raw and reimported 750 nM records both yield one conflict covering two observations at 500 nM. This holds for a point value and a lower bound that was inconclusive at export. | `test_mixed_export_preserves_original_evidence_when_rechecking_cutoff` |

## 4. Commands run

- `pytest backend/tests -q -p no:cacheprovider` via a `python -B` wrapper that disabled dotenv loading passed **262 tests**, with three scikit-learn convergence warnings.
- `python -B backend/tests/run_workspace_curation_proxy.py` passed all **3** tests through Next.js route handlers, loopback Flask and a stub Study store.
- From `frontend/`, `node app/DataCollection/test_collection_stream.mjs` passed **3** tests and `python -B app/DataCollection/test_collection_csv.py` passed **4**.
- `pnpm lint` passed. `pnpm build` compiled with the project configuration and hit Windows `spawn EPERM` at type checking. The build completed in the isolated frontend copy with local dependency copies and Next.js worker threads limited to two. I verified the standalone server and traced Next.js package. The temporary worker settings apply to that copy.
- `reconcile_activity_labels.py` matched the three input hashes, every archived audit and transition, and pooled SHA-256 `077c04118f4a0c0d2ac63b21c3007eab06bc32a120eabc124522ac8ad97587ae`. The retained counts were 30,359 pooled ChEMBL, 30,733 target-specific ChEMBL and 309 article-disjoint BindingDB groups.
- `run_repeated_benchmark.py` on the existing synthetic fixture at seed 42 recorded **500 nM** with the saved cutoff and **10,000 nM** with the explicit override in both manifests and repeated summaries. Both successful script runs used temporary runtime storage and disabled dotenv loading.
- Scoped `git diff --check` passed.

## 5. Checks

The local fixtures verified one surviving CCN feature row for the numeric-ID conflict, consistent Study labels, two valid regression inputs and durable exclusion counts. The endpoint tests rejected both measured and configured class-only IC50 when paired with measured Ki. The archived reconciliation matched with RDKit 2026.03.1, pandas 3.0.3, NumPy 2.4.4 and scikit-learn 1.8.0.

Staging checks for the orchestrator

1. Stub one IC50 target in nM with `CCO > 10000`, `CCN <= 10000`, `CCC = 100`, `CCC > 10000`, `COC = null` and `CCCl = 0`. GET `/api/chembl-data-stream` and `/DataCollection/results` with `uniprot_id=<fixture accession>&activity_type=IC50&threshold=10000` and download the CSV. POST to the disposable Study’s `/collection-jobs` route with `workspace_target_ids` containing the fixture target ID, `activity_type: "IC50"` and `threshold_nm: 10000`. Verify six saved raw observations. The curated results should show CCO Inactive and CCN Active with null pIC50, one conflict, one missing activity and one non-positive activity.
2. Upload the fixture through `/api/training/upload` with classes omitted and again with deliberately wrong classes. POST to `/api/training/process-data` and expect the same two labels. Run CCO at 100 nM for `00123` and 20,000 nM for `123` with protein encoding on and off. Expect two rows with opposing labels. Then upload measured `CCO,123,25,=` and separate labels `C(C)O,123,Inactive` plus `CCN,T2,Active`. Expect one conflict and only Active CCN in the feature set.
3. Save `CCO > 500` and `CCN = 750` with `collection_config.threshold_nm = 500` via the Study `/datasets` route. POST to `/datasets/{datasetId}/curate` and `/datasets/{datasetId}/prepare` and expect `label_counts = {"0": 2}`. Repeat with 25 nM CCO carrying the target UniProt ID, unannotated Inactive `C(C)O` and unannotated Active CCN. Verify one CCO conflict in the curation audit and `{"1": 1}` in preparation. For the regression case, curate CCO at 100 nM alongside standalone CCN at pIC50 6.0 and prepare with `task_type: "regression"`. Expect `{"6.0": 1, "7.0": 1}`. Offline, export the agreeing 750 nM CCO and explicit Active OCC group at 10,000 nM and recheck it at 500 nM. Expect one conflict covering two source observations.
4. Save the measured CCO and explicit Inactive `C(C)O` as separate datasets for the same Study target and curate and prepare each. POST to `/training-runs` with both dataset IDs, `task_type: "classification"`, `architecture: "separate_models"`, `model_names: ["random_forest"]` and `confirm_training: true`. POST to `/training-runs/{runId}/execute` and poll `GET /training-runs/{runId}`. Expect a failed run with one conflict covering two observations in `result_summary.activity_curation` and no artifact IDs. Repeat with measured Ki paired first with measured IC50 and then with class-only IC50 specified in `collection_config.activity_type`. Expect both runs to fail before artifact creation. Remove the synthetic Study and associated artifacts.

## 6. Open issues

- Staging verification and Figure 4 regeneration remain pending. The ModelBench upload help still lists `bioactivity_class` as mandatory.
- The XLSX fixture passed locally with openpyxl. The web image installs `backend/requirements-lock.txt`, which lists neither openpyxl nor xlrd. Confirm Excel engine availability on staging before claiming hosted Excel support.
- Initial diagnostic CLI attempts loaded Flask with dotenv enabled and initialized its default local logging. They stopped on an input path and a model name error. The diagnostics printed no secret values. The verification reruns disabled dotenv and used temporary runtime paths.

## 7. Manuscript impact

| Section and current wording | Proposed replacement |
|---|---|
| `02_implementation_methods.md`, Data and features. “ModelBench previews and validates uploaded CSV or Excel tables with required columns `smiles` and `bioactivity_class`, using Active and Inactive as labels.” | “ModelBench accepts SMILES with measured activities or explicit Active and Inactive labels. It reads protein identifiers as text and groups observations by protein and curated canonical SMILES before optional target encoding.” Confirm hosted Excel support before naming that format. |
| `02_implementation_methods.md`, Bioactivity Collection and Chemical Curation. “The workspace preserves raw records and stores curated versions with exclusion summaries.” | “The workspace preserves raw records and groups activity evidence by the owning Study target and curated canonical SMILES. Curated records preserve source identifiers, measurements and explicit class evidence for reimport. Groups with conflicting labels are excluded. Valid standalone pIC50 values remain available for regression preparation.” |
| `02_implementation_methods.md`, Target Modeling Workspace. “Candidate review includes task-specific metrics and applicability-domain summaries.” The run-level exclusion audit is missing. | “Training-run summaries report activity exclusions found after combining selected datasets. Candidate review includes task-specific metrics and applicability-domain summaries.” |
| `03_results.md`, Tables 3 and 4. | These fixes reproduced the archived label audits and transitions. Use the previously proposed numerical wording in `PROPOSED_TEXT.md` for the qualifier-aware benchmark revision. |
