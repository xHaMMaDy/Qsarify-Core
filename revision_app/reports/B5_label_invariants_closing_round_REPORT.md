## 1. Summary

Study regression preparation and training now retain only pIC50 `[6.0]` in the closing fixture and report one conflict covering two observations.
Curated CSV and JSON preserve class-only provenance. A truly blank measurement still counts as missing.
ModelBench preserves literal `NA` and `NULL` target IDs through both reads. Its class-only upload keeps the supplied labels by design.
The ten-route matrix is covered locally. The backend suite passed 286 tests. Staging and the standalone frontend build remain unverified.

## 2. Files changed

- `backend/app.py` preserves literal target identifiers on CSV and Excel upload and on the stored CSV reread.
- `backend/services/activity_curation.py` preserves each explicit source observation and marks class-only groups with an empty measurement array.
- `backend/services/dataset_curation.py` reconciles explicit labels for Study datasets and retains standalone finite pIC50 controls.
- `backend/services/workspace_preparation.py` uses Study curation before computing features.
- `backend/services/workspace_training_jobs.py` uses Study curation across selected datasets for both tasks and includes explicit regression evidence in endpoint compatibility checks.
- `backend/tests/test_activity_curation.py` verifies browser CSV and JSON reimport, provenance counts, cutoffs, and endpoint separation.
- `backend/tests/test_qsarify_contracts.py` covers ModelBench uploads and the Flask Study endpoints.
- `backend/tests/test_workspace_collection_jobs.py` covers the Flask stream and background collection against synthetic ChEMBL responses.
- `backend/tests/test_workspace_training_jobs.py` checks the actual feature inputs for classification and regression.
- `backend/experiments/b1-activity-qualifiers/PROPOSED_TEXT.md` names the application paths that check agreement.
- `revision_app/reports/B5_label_invariants_closing_round_REPORT.md` records the evidence and staging checks.

## 3. Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| Study curate → prepare → regression training | Training restored measured CCO after curation excluded its conflict with explicit Inactive OCC. | Preparation and training both yield `[6.0]` for CCN. The conflict spans two observations. | `test_study_regression_conflict_is_excluded_before_preparation_and_training` |
| Study class-only input | Curation could pass opposite explicit labels through to features. | The CCO/OCC conflict is excluded before preparation and training. Active CCN survives. | `test_study_class_only_conflicts_are_excluded_before_features` |
| Browser Data Collection CSV → offline reimport | The CSV's blank measurement columns could cause unrelated Active CCN to be discarded. | CCN survives the 500 nM recheck. In the extended fixture the CCO conflict still spans two observations, the bound and point controls on separate targets survive, and a genuinely blank measurement counts as missing. | `test_browser_csv_preserves_activity_evidence_and_saved_cutoff` |
| Curated JSON → offline reimport | Two agreeing explicit activity IDs became one source observation. | Both IDs survive export. Adding an opposing measured row produces one three-observation conflict. | `test_class_only_json_export_preserves_each_explicit_activity_id` |
| ModelBench upload → process | Pandas converted `NA` and `NULL` IDs to missing values, creating a false cross-target conflict. | CSV and XLSX retain all three rows and report zero conflicts, with target encoding on or off. | `test_modelbench_preserves_literal_na_and_null_target_ids` |
| ModelBench class-only upload | Supplied labels reached features without activity curation. | The three-row Active CCO, Inactive OCC and Active CCN fixture still yields three feature rows. The proposed text limits the agreement claim to the routes that apply it. | `test_modelbench_class_only_upload_passes_explicit_labels_through` |

## 4. Commands run

- From `backend/`, `python -m pytest tests -q` passed **286 tests** with `PYTHON_DOTENV_DISABLED=1`, `PYTHONDONTWRITEBYTECODE=1` and `LOKY_MAX_CPU_COUNT=1`. The initial baseline run hit Windows named-pipe access errors in parallel scikit-learn jobs. A subsequent run exposed shared test rate limits, which the new ModelBench fixture now isolates.
- `python -B backend/tests/run_workspace_curation_proxy.py` passed **3** loopback tests. From `frontend/`, `python -B app/DataCollection/test_collection_csv.py` passed **4** tests and `node app/DataCollection/test_collection_stream.mjs` passed **3**.
- `pnpm lint` and `pnpm exec tsc --noEmit --incremental false` passed in temporary frontend copies without project environment files. The checkout already had `node_modules`. `pnpm install --frozen-lockfile --ignore-scripts` with a temporary store passed in the isolated copy that needed dependencies.
- `pnpm build` initially failed to resolve dependencies across the Windows drive junction. With dependencies installed in the copy, webpack compiled, then the type-check worker failed with `spawn EPERM`. A temporary one-worker, worker-thread configuration passed compilation and type checking, then failed during static generation with `DataCloneError` for the webpack configuration function.
- `git diff --check` passed on the B5 changes. The repository-wide check flagged whitespace in the concurrent revision queue files.

## 5. Checks

### Invariant matrix

I1 covers lower-bound labels. I2 covers invalid measurements. I3 covers opposing labels for one target and canonical structure. I4 covers incompatible endpoint types. I5 covers reuse of saved cutoffs.

| Input route | I1 | I2 | I3 | I4 | I5 |
|---|---|---|---|---|---|
| Direct Flask collection stream | `test_collection_stream_curates_groups_and_job_keeps_raw_rows` | `test_collection_stream_curates_groups_and_job_keeps_raw_rows` | `test_collection_stream_curates_groups_and_job_keeps_raw_rows` | `test_collection_stream_refuses_to_combine_incompatible_endpoints` | out of scope — A fresh collection uses the request cutoff. |
| Browser Data Collection export | `test_browser_csv_preserves_activity_evidence_and_saved_cutoff` | `test_browser_csv_preserves_activity_evidence_and_saved_cutoff` | `test_browser_csv_preserves_activity_evidence_and_saved_cutoff` | `test_browser_csv_preserves_activity_evidence_and_saved_cutoff` | `test_browser_csv_preserves_activity_evidence_and_saved_cutoff` |
| Background workspace collection | `test_collection_stream_curates_groups_and_job_keeps_raw_rows` | `test_collection_stream_curates_groups_and_job_keeps_raw_rows` | out of scope — Collection stores opposing raw observations for downstream curation. | out of scope — Collection stores individual assay observations without aggregating values. | out of scope — Collection saves its cutoff on the dataset and raw records, and Study routes handle reuse. |
| Study curate then prepare | `test_workspace_flask_curation_and_preparation_use_saved_cutoff` | `test_workspace_flask_curation_and_preparation_use_saved_cutoff` | `test_study_curation_preparation_and_training_group_by_owning_target`, `test_study_class_only_conflicts_are_excluded_before_features` | `test_study_flask_curate_and_prepare_reject_incompatible_endpoints` | `test_workspace_flask_curation_and_preparation_use_saved_cutoff` |
| Study training (classification) | `test_training_reevaluates_legacy_workspace_labels_from_raw_qualifiers[classification]` | `test_training_reevaluates_legacy_workspace_labels_from_raw_qualifiers[classification]` | `test_training_reconciles_mixed_evidence_across_datasets`, `test_study_class_only_conflicts_are_excluded_before_features` | `test_training_rejects_ki_and_ic50_before_features` (classification cases) | `test_training_reevaluates_legacy_workspace_labels_from_raw_qualifiers[classification]` |
| Study training (regression) | `test_training_reevaluates_legacy_workspace_labels_from_raw_qualifiers[regression]` | `test_training_reevaluates_legacy_workspace_labels_from_raw_qualifiers[regression]` | `test_study_regression_conflict_is_excluded_before_preparation_and_training` | `test_training_rejects_ki_and_ic50_before_features` (regression cases) | `test_training_reevaluates_legacy_workspace_labels_from_raw_qualifiers[regression]` |
| ModelBench measured upload | `test_modelbench_reuses_cutoff_and_filters_invalid_measurements[measured]` | `test_modelbench_reuses_cutoff_and_filters_invalid_measurements[measured]` | `test_modelbench_recomputes_measured_labels_before_features` | `test_modelbench_rejects_incompatible_endpoints_before_features[measured]` | `test_modelbench_reuses_cutoff_and_filters_invalid_measurements[measured]` |
| ModelBench class-only upload | out of scope — The upload supplies explicit classes without assay qualifiers. | out of scope — The upload supplies explicit classes without measurements. | out of scope — ModelBench deliberately uses explicit labels as supplied for this route, as shown by `test_modelbench_class_only_upload_passes_explicit_labels_through`. | out of scope — The route computes features without combining activity values. | out of scope — The route has no measured activity that could be relabelled at a saved cutoff. |
| ModelBench mixed two-file upload | `test_modelbench_reuses_cutoff_and_filters_invalid_measurements[mixed]` | `test_modelbench_reuses_cutoff_and_filters_invalid_measurements[mixed]` | `test_modelbench_conflicting_mixed_upload_counts_exclusion_before_features` | `test_modelbench_rejects_incompatible_endpoints_before_features[mixed]` | `test_modelbench_reuses_cutoff_and_filters_invalid_measurements[mixed]` |
| Offline benchmark reimport | `test_browser_csv_preserves_activity_evidence_and_saved_cutoff` | `test_browser_csv_preserves_activity_evidence_and_saved_cutoff` | `test_class_only_json_export_preserves_each_explicit_activity_id` | `test_offline_reimport_rejects_incompatible_endpoint_provenance` | `test_benchmark_runner_emits_reproducible_artifacts[500]`, `test_browser_csv_preserves_activity_evidence_and_saved_cutoff` |

The browser test runs the actual results projection and CSV serializer. It verifies that different target–endpoint groups retain their own provenance. The stream and offline incompatibility tests exercise rejection when different endpoints occur within one group. Regression lower bounds can supply class evidence and cannot supply a point response.

The pooled, target-specific and BindingDB input headers show measurement columns without nested export provenance. Their benchmark path still uses the same classification and measurement-aggregation code. I left the archived evaluations at their verified results, including pooled groups **31,193 → 30,359**, **1,011** Active → Inactive and **834** exclusions.

### Staging checks for the orchestrator

1. Upload CSV and XLSX through `/api/training/upload` with `CCO,NA,25,=`, `OCC,NULL,20000,=` and `CCN,NA,25,=` in the columns `smiles,protein_id,standard_value,standard_relation`. Verify preview IDs `NA,NULL,NA`. POST to `/api/training/process-data` with fingerprints enabled, first without encoding and then with `protein_id` encoding. Expect three rows and zero conflicts. Repeat with two files containing measured `CCO,123,25,=` and explicit `OCC,123,Inactive` plus `CCN,T2,Active`. Expect one conflict covering two observations and only Active CCN.
2. In a disposable signed-in Study, POST to `/api/target-intelligence/workspaces/{workspaceId}/datasets` with the owning target ID and records for measured CCO at 100 nM, explicit Inactive OCC and CCN at pIC50 6.0. POST to `datasets/{datasetId}/curate` and then `datasets/{datasetId}/prepare` under the same workspace prefix with `task_type=regression` in the prepare body. Expect one two-observation conflict at curation and `{"6.0":1}` at preparation. For an end-to-end training run, save a fresh version adding benzene at pIC50 6.5 so two scaffolds survive. Curate and prepare it. POST to `training-runs` with that dataset ID, `confirm_training=true`, `task_type=regression`, `architecture=separate_models` and `model_names=["random_forest"]`. POST to `training-runs/{runId}/execute` and poll the run. Expect `ready_for_review`, one two-observation conflict in `result_summary.activity_curation` and two records across the two partitions. Remove the synthetic Study and artifacts.
3. Curate measured CCO at 750 nM with explicit Active OCC and Active CCN at a 10,000 nM cutoff. In the staging browser, intercept `/DataCollection/results?*` for a synthetic collection and replay a result event containing those curated rows and their summary. Click **Download CSV**. Reimport at 500 nM with `prepare_benchmark_frame` and verify that only Active CCN survives, with one two-observation conflict. For JSON, curate two Active CCO/OCC rows with activity IDs 17 and 18 plus an unrelated 25 nM control. Export and reload the JSON, add OCC at 750 nM with a 500 nM cutoff, and verify one conflict covering three observations.

## 6. Open issues

- Hosted verification and a full standalone frontend build remain pending. The hosted Excel engine is unverified. The web Dockerfile uses `backend/requirements-lock.txt`, which lists neither `openpyxl` nor `xlrd`.
- Legacy exports without the original explicit evidence cannot recover it from the representative row. Re-export from the source rows to preserve those observations.
- The orchestrator owns the independent cross-check, commit, changelog entry and manuscript edits. This worker made no hosted requests or Supabase writes.

## 7. Manuscript impact

| Section and affected wording | Proposed wording |
|---|---|
| `02_implementation_methods.md`, **Target Modeling Workspace**. “Candidate review includes task-specific metrics and applicability-domain summaries.” The surrounding paragraph omits agreement checks across selected datasets. | Add before that sentence. “Study curation, preparation and training check agreement between measured and explicit class observations by owning target and canonical SMILES. Opposing evidence excludes the group from both classification and regression. Regression can retain standalone finite pIC50 values, and training summaries report conflicts found across datasets.” |
| `02_implementation_methods.md`, **Bioactivity Collection and Chemical Curation → Curation**. “The median measurement is calculated before labelling activities of at most 10,000 nM as Active.” | “At the benchmark cutoff of 10,000 nM, lower bounds at or above the cutoff supported Inactive, and upper bounds at or below it supported Active. Only point measurements contributed to the median. Groups with opposing or exclusively inconclusive evidence were excluded.” |
| Same subsection. “The workspace preserves raw records and stores curated versions with exclusion summaries.” Export and reimport provenance is missing. | “The workspace preserves raw records and stores curated versions with exclusion summaries. Curated records retain individual explicit class observations and measured provenance separately. CSV and JSON reimport use that evidence for agreement checks. Study and benchmark reuse the saved measurement cutoff, with an explicit override available in the benchmark.” |
| `02_implementation_methods.md`, **ModelBench and Machine Learning Methods → Data and features**. “ModelBench previews and validates uploaded CSV or Excel tables with required columns `smiles` and `bioactivity_class`, using Active and Inactive as labels.” | “ModelBench accepts SMILES with measured activity or explicit Active and Inactive labels. It preserves target IDs as text, including literal `NA` and `NULL`. Measured and mixed uploads exclude conflicting groups by target and canonical SMILES before generating features. Class-only uploads use the labels supplied by the user.” Name Excel once verified on staging. |
