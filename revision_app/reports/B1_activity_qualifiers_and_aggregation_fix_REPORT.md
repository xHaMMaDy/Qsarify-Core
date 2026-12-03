## 1. Summary

- Flask now applies qualifier-aware labels and compound grouping to public ChEMBL results. Background collection keeps the raw observations.
- ModelBench accepts measured uploads and recomputes their labels before feature generation. Explicit class-only uploads retain their labels.
- Flask and offline reimport honor a saved cutoff for legacy rows. Workspace training rejects mixed endpoint types within one response.
- The full backend suite passed. Workspace cutoff forwarding and browser audit display still require changes in two read-only Next.js routes.

## 2. Files changed

- `backend/app.py` applies shared rules to collection and ModelBench and reads the workspace cutoff from `collection_config`.
- `backend/services/activity_curation.py` distinguishes measurement fields from identifiers, retains endpoint types in source observations and rejects incompatible groups.
- `backend/services/dataset_curation.py` curates measured and class-only records together and backfills the saved cutoff.
- `backend/services/workspace_collection_jobs.py` persists the raw rows from the shared annotator.
- `backend/services/workspace_training_jobs.py` checks compatible endpoint types before aggregation and preserves class-only rows alongside measurements.
- `backend/experiments/collect_case_study.py` reuses the raw annotations produced by Flask.
- `backend/experiments/run_benchmark.py` imports saved workspace JSON, distinguishes omitted and explicit cutoffs, and records the effective cutoff.
- `backend/experiments/run_repeated_benchmark.py` passes through omitted cutoffs and reports the effective value in the repeated summary.
- `backend/experiments/run_oecd_validation.py` honors row cutoffs by default and reports the effective training cutoff.
- `backend/experiments/run_validation_diagnostics.py` honors row cutoffs by default and records the effective value.
- `backend/experiments/build_builtin_ad_model.py` honors row cutoffs by default and reports the effective value in model metadata.
- `backend/experiments/run_target_holdout.py` uses the input cutoffs and records the effective value.
- `backend/experiments/run_y_randomization.py` uses the input cutoffs before label permutation and reports the effective value.
- `backend/tests/test_activity_curation.py` covers mixed class-only and measured rows, missing and invalid measurements, and endpoint provenance.
- `backend/tests/test_benchmark_runner.py` covers saved JSON reimport, an explicit override, and manifest output.
- `backend/tests/test_qsarify_contracts.py` exercises Flask workspace curation and preparation and the ModelBench upload-to-features path.
- `backend/tests/test_workspace_collection_jobs.py` exercises direct Flask streaming and background persistence with the same six observations.
- `backend/tests/test_workspace_training_jobs.py` covers mixed records and rejects the 25 nM Ki and 100 nM IC50 selection.
- `backend/experiments/b1-activity-qualifiers/RESULTS.md` documents the local checks and identifies the legacy CSV columns.
- `backend/experiments/b1-activity-qualifiers/PROPOSED_TEXT.md` records manuscript wording and evidence provenance.
- `revision_app/reports/B1_activity_qualifiers_and_aggregation_fix_REPORT.md` records the implementation, verification and handoff.

## 3. Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
| --- | --- | --- | --- |
| Flask `GET /api/chembl-data-stream` | Numeric-only labels on raw rows. Missing values could become Inactive. | CCO Inactive and CCN Active, both with null pIC50. Audit records six observations, one conflict, one missing value and one non-positive value. | `test_collection_stream_curates_groups_and_job_keeps_six_raw_rows` |
| Background workspace collection | A separate annotation pass corrected the raw labels. | The shared annotation path keeps all six raw observations, alternate relations and the saved policy IDs. | Same test, using an in-memory worker store |
| Browser `/DataCollection/results` | B2 applied shared curation to raw Flask output. | It exports the same two curated groups. Its second curation pass reports two input rows and zero exclusions. | B2 bridge smoke test and `test_collection_csv.py` |
| ModelBench upload and process-data | Upload required a class column. Processing trusted supplied classes. | Measured CSVs with and without supplied classes produce the same two feature records. The class-only control retains its user labels. | `test_modelbench_recomputes_measured_labels_before_features` |
| Workspace curate and prepare | Legacy rows lost the cutoff when the proxy sent only records. | Flask returns both fixture rows as Inactive and preparation retains both when Flask receives the saved 500 nM cutoff. The Next.js proxy still omits it. | `test_workspace_flask_curation_and_preparation_use_saved_cutoff` and the proxy source |
| Offline benchmark reimport | An omitted cutoff forced 10,000 nM. | Saved workspace JSON uses 500 nM by default. Both the default and an explicit 10,000 nM override appear in their respective manifests. | `test_benchmark_runner_emits_reproducible_artifacts` and synthetic repeated CLI runs |
| Workspace, benchmark and training inputs | An activity ID could make a class-only row look measured. One measured row could also force all workspace curation rows through the measured path. | Identifier-only labels survive. Explicitly missing, invalid or malformed measurements cannot supply feature labels. | `test_identifier_only_labels_survive_mixed_rows_but_invalid_measurements_do_not` and the training input regression |
| Workspace model training | Ki and IC50 could be averaged under one endpoint label. | Known endpoint types are preserved in source observations. The 25 nM Ki and 100 nM IC50 selection is rejected before aggregation. | `test_endpoint_identity_survives_curation_and_prevents_mixed_point_estimate` and `test_training_rejects_ki_and_ic50_before_aggregation` |

## 4. Commands run

- `python -m pytest backend/tests -q` passed **242 tests** with three logistic-regression convergence warnings in both the local and archived package environments. Dotenv loading was disabled, the suite used temporary runtime paths, and the Windows run used `LOKY_MAX_CPU_COUNT=1`.
- `python frontend/app/DataCollection/test_collection_csv.py` passed all three tests. A separate smoke test passed the curated six-row Flask fixture through the current browser bridge and reproduced the audit loss.
- `python backend/experiments/reconcile_activity_labels.py` used the pooled ChEMBL, ChEMBL provenance and article-disjoint BindingDB inputs listed in `label_reconciliation.json`. The local environment (RDKit 2025.03.2, pandas 3.1.1 and NumPy 2.4.6) retained six additional Active groups under both policies in the pooled and ChEMBL training inputs. With RDKit 2026.03.1, pandas 3.0.3, NumPy 2.4.4 and scikit-learn 1.8.0, all three audits and transition tables matched the archive exactly, and the reconstructed CSV reproduced the archived SHA-256. The archived Table 3 and Table 4 evaluations were preserved.
- `python backend/experiments/run_repeated_benchmark.py` passed on a synthetic workspace JSON fixture with seed 42. Both the per-seed manifest and repeated summary recorded 500 nM by default and 10,000 nM with `--activity-threshold-nm 10000`. The affected experiment entry points also passed `--help`.
- `pnpm lint` and `pnpm exec tsc --noEmit` passed in temporary frontend copies without environment files. Existing dependencies were used. The same-drive `pnpm build` compiled successfully and then hit Windows `spawn EPERM` at the type-checking worker.
- `git diff --check` passed on the task paths.

## 5. Checks

Local tests used synthetic fixtures and stubbed stores. Flat measured uploads treat blank measurement cells as missing. Workspace JSON preserves the distinction between an absent field on a class-only row and an explicitly missing measurement.

**Staging checks for the orchestrator**

1. In a disposable Study, stub one ChEMBL target in nM with `CCO > 10000`, `CCN <= 10000`, `CCC = 100`, `CCC > 10000`, `COC = null` and `CCCl = 0`. Use the 10,000 nM cutoff.
2. Open Flask `/api/chembl-data-stream` and browser `/DataCollection/results` with `?uniprot_id=<fixture-accession>&activity_type=IC50&threshold=10000`. POST to `/api/target-intelligence/workspaces/{workspaceId}/collection-jobs` with the synthetic target ID in `workspace_target_ids`, `activity_type` set to `IC50`, and `threshold_nm` set to 10000. Check six saved raw observations and two curated compounds in the stream and CSV. Expect CCO Inactive and CCN Active, both with null pIC50. Verify the source qualifiers, policy IDs, one conflicting group, one missing value and one non-positive value.
3. Upload the raw fixture to ModelBench without `bioactivity_class`, then with deliberately wrong classes. Generate features and compare the two retained structures and labels. Upload a separate class-only file with CCO Active and CCN Inactive and verify both labels.
4. Save `CCO > 500` and `CCN = 750` with 500 nM only in `collection_config.threshold_nm`. Call the workspace dataset `/curate` and `/prepare` routes. Expect both Inactive and two class-zero feature rows. Pass the same saved JSON to the offline runner without a cutoff flag and check the effective cutoff in the manifest. Use the minimal two-row fixture for curation and add class-only controls if running through a full classifier split.
5. Prepare separate datasets for the same synthetic target containing 25 nM Ki and 100 nM IC50 for CCO. Submit a `separate_models` run selecting both datasets via the Study’s `/training-runs` route, then call `/training-runs/{runId}/execute`. Verify the run fails with the incompatible-endpoints error before producing an artifact. Remove the synthetic Study and its artifacts.

## 6. Open issues

- The workspace curate proxy must select `collection_config` and forward `{ records, collection_config }` to Flask. `/DataCollection/results` must pass through terminal Flask payloads that already contain a curation summary. These files were outside the permitted edit paths. ModelBench’s browser help also still describes the old required columns.
- A complete production build and the staging sequence are pending.
- `pooled_with_relations.csv` is reconstructed raw input. The legacy columns still contain 1,130 Active rows reported as `> 10000 nM` with populated pIC50 and 55 Inactive rows with missing or non-positive values. The corrected benchmark and ModelBench recompute classes from the measurements. A training-ready export contains curated compound groups and their source measurements.
- Figure 4 needs regeneration. The sensitivity, permutation, cross-target, bundled-predictor and docking-linked results retain their original analysis provenance.

## 7. Manuscript impact

| Section and current sentence or item | Proposed replacement |
| --- | --- |
| `02_implementation_methods.md`, Bioactivity Collection and Chemical Curation. “The median measurement is calculated before labelling activities of at most 10,000 nM as Active.” | “For the reported benchmarks, we grouped measurements by target and curated canonical SMILES. At 10,000 nM, `=` and `~` supplied point values, `>` and `>=` bounds at or above the cutoff supported Inactive, and `<` and `<=` bounds at or below it supported Active. We excluded groups with conflicting or exclusively inconclusive evidence. Only point measurements entered the median. Groups supported solely by decisive bounds received a class without a point estimate.” |
| `02_implementation_methods.md`, Data Collection output in Table 2, and “The workspace preserves raw records and stores curated versions with exclusion summaries.” | After staging verification, “Data Collection reports curated compounds with source relation qualifiers and exclusion counts. Background collection preserves raw assay rows. Workspace curation uses the saved activity cutoff for measurements without a row cutoff.” |
| `02_implementation_methods.md`, ModelBench and Machine Learning Methods. The upload sentence requires `smiles` and `bioactivity_class`. | After staging verification, “ModelBench accepts CSV or Excel files with SMILES and activity evidence and derives classes before feature generation. Separately uploaded class-only files retain their supplied Active and Inactive labels.” |
| `02_implementation_methods.md`, Target Modeling Workspace. “A pooled dataset retains target identity, with a fixed categorical encoding when selected.” | Add “Each training response uses compatible endpoint types. The workspace rejects a selection that would combine distinct measured endpoints in the same response.” Keep the expert-assessment sentence in `03_results.md`. |
| `00_front_abstract.md`, Results, and `04_discussion_conclusion.md`, Conclusions. Pooled and external balanced accuracy are reported as 0.695 ± 0.014 and 0.528 to 0.629. | “Across three scaffold-disjoint splits, pooled random forest balanced accuracy was 0.718 ± 0.004 (mean ± sample SD), compared with 0.500 for the majority-class baseline. In retrospective BindingDB testing, balanced accuracy ranged from 0.517 to 0.562 across the four targets with both classes represented.” |
| `03_results.md`, ModelBench benchmark. The sentences report 31,193 groups and random forest MCC 0.502 ± 0.028. | “Of 42,374 input rows, 42,197 passed the activity and structure filters. Qualifier-aware aggregation retained 30,359 target–compound groups, comprising 22,903 Active and 7,456 Inactive groups. Random forest achieved balanced accuracy of 0.718 ± 0.004 and MCC of 0.532 ± 0.010.” Use the corrected Table 3 cells and regenerate Figure 4 from the corrected seed summary. |
| `03_results.md`, Independent external evaluation. “Table 4 reports performance of the fixed target-specific models.” | “Table 4 reports retrospective BindingDB performance for the refitted target-specific models. Agreement-based aggregation retained 309 external target–compound groups, including 146 Active groups. VISFATIN contributed six Active groups.” Use the verified Table 4 values and intervals. |
| `03_results.md`, Cross-target stress test. “A leave-one-target-out stress test used the same deduplicated ChEMBL data.” The Supplementary Table S2 caption describes the same test. | “The archived leave-one-target-out stress test used the original numeric-median labels.” Apply the same qualification to the caption and identify the original label policy alongside the archived sensitivity and permutation results. |
| `supp_S2_reproducibility_map.md`, main QSAR inputs. The pooled input is identified by the original SHA-256 beginning `8a06f0d7`. | “We joined the original pooled input to the ChEMBL provenance archive by target and activity ID. The reconstructed input has SHA-256 `077c04118f4a0c0d2ac63b21c3007eab06bc32a120eabc124522ac8ad97587ae`. It retains the original class and pIC50 columns for reconciliation. The corrected benchmark recalculates its endpoint from the measurements and qualifiers.” |
