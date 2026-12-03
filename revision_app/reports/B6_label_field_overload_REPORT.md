## 1. Summary

Workspace classification uses `bioactivity_class` and regression uses finite `pIC50`.\
ModelBench uploads, Study curation and reimports, and the stored-dataset loader use one normalizer at dataset ingress. It audits legacy aliases and rejects contradictory class fields before features.\
Regression produced `[6.25, 6.75, 6.0]` in both input orders on the raw and curated-only paths. Preparation reported three responses, one collapsed group and zero exclusions.\
All 298 backend tests and three loopback proxy tests passed.

## 2. Files changed

| Path | Change |
|---|---|
| `backend/app.py` | Normalize ModelBench uploads before preview and storage, and carry the conversion count into the processing audit. |
| `backend/services/activity_curation.py` | Convert legacy aliases at ingress, assemble reconciled response fields from observations, and count source observations. |
| `backend/services/dataset_curation.py` | Normalize records entering Study curation and count excluded observations across activity groups and standalone rows. |
| `backend/services/workspace_preparation.py` | Emit canonical response fields and report source exclusions independently of group collapse. |
| `backend/services/workspace_training.py` | Build responses exclusively from the explicit field for the selected task. |
| `backend/services/workspace_training_jobs.py` | Normalize raw or fallback curated records when loading a saved dataset, and attach the audit or validation error to the run. |
| `backend/tests/test_qsarify_contracts.py` | Check ModelBench upload conversion and contradiction rejection in both orders. |
| `backend/tests/test_workspace_preparation.py` | Check explicit classification output in both orders. |
| `backend/tests/test_workspace_training_jobs.py` | Check exact regression responses, curated-only compatibility, exclusion counts and classification rejection in both orders. |
| `backend/experiments/b1-activity-qualifiers/RESULTS.md` | Update the Study route invariant matrix. |
| `backend/experiments/b1-activity-qualifiers/PROPOSED_TEXT.md` | Add proposed Methods wording on legacy inputs and preparation audits. |
| `revision_app/reports/B6_label_field_overload_REPORT.md` | Record implementation, checks and manuscript impact. |

## 3. Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| ModelBench upload and processing | A CSV with only the legacy class column failed validation. A legacy alias alongside an explicit class was ignored. | Binary aliases become explicit classes in the preview. The processing audit counts two conversions on the synthetic upload. Contradictory fields return HTTP 400. | `test_modelbench_normalizes_legacy_classes_on_upload_in_either_order` |
| Study curation and curated-record reimport | A class-only group could carry its representative's legacy field. | The curated response comes from source evidence. A matching alias is counted and removed at ingress. A contradictory alias returns HTTP 400. | `test_study_regression_preserves_each_agreeing_finite_response_in_either_order`, `test_study_classification_rejects_conflicting_legacy_alias_in_either_order` |
| Study feature preparation | The three-response fixture could report one exclusion. Prepared records used the generic `label` key. | Three observations yield three numeric responses, one collapsed group and zero exclusions in both orders. Prepared records use `pIC50` or `bioactivity_class`. The separate conflict fixture excludes three source observations, including the standalone response, and reports two observations supplying conflicting class evidence. | `test_study_regression_preserves_each_agreeing_finite_response_in_either_order`, `test_study_regression_conflict_is_excluded_before_preparation_and_training`, `test_classification_preparation_is_scaffold_aware_and_counts_labels` |
| Study regression job | For the same three responses, the raw path preserved the numeric values but the old curated copy could produce `[1.0, 1.0, 6.0]`. | Raw rows, newly curated rows and an older curated copy with the representative alias all yield `[6.25, 6.75, 6.0]` in both orders. A standalone legacy numeric response also survives conversion. | `test_study_regression_preserves_each_agreeing_finite_response_in_either_order`, `test_study_regression_converts_legacy_numeric_response_in_either_order` |
| Study classification job | A binary alias could overwrite an explicit Inactive class and keep the contradictory CCO group. | Inactive CCO with `label=1`, Active OCC and Inactive CCN fail input validation before features in both orders. The run reports the conflicting fields and creates zero artifacts for both raw and curated-only storage. | `test_study_classification_rejects_conflicting_legacy_alias_in_either_order` |

## 4. Commands run

- From `backend/`, `python -m pytest tests -q` passed **298 tests** with `PYTHON_DOTENV_DISABLED=1` and `LOKY_MAX_CPU_COUNT=1`. The first run at default parallelism had eight failures in the Windows sandbox. The single-worker run passed with three scikit-learn convergence warnings.
- `python -B tests/run_workspace_curation_proxy.py` passed **3/3** against loopback Flask and fake storage.
- `pnpm lint` passed in a frontend copy with existing dependencies and synthetic settings. Dependencies were already present.
- `pnpm build` compiled successfully in the same-drive copy and then stopped on `spawn EPERM`. A thread-based retry compiled and passed lint and type checks before `DataCloneError` in static generation. A generate-only retry hit the same error. The copies excluded environment files.
- Scoped `git diff --check` passed. Searched backend source with `rg` for the quoted bare key, its boundary constant and CSV fixture header. Read the archived reconciliation counts and reconstructed pooled header.

## 5. Checks

**Bare-key search results**

| Match | Disposition |
|---|---|
| `backend/services/activity_curation.py:28`, `:31`, `:135` | Boundary conversion. The constant names the old field, the projection excludes it from reconciled metadata, and `pop` is the sole QSAR record value read. |
| `backend/tests/test_workspace_training_jobs.py:437`, `:465`, `:467`, `:486`, `:497`, `:500`, `:513`, `:568` | Test fixtures and assertions for conversion, rejection and absence after ingestion. |
| `backend/tests/test_workspace_preparation.py:18`, `backend/tests/test_qsarify_contracts.py:1004`, `backend/tests/test_activity_curation.py:16` | Test assertion, CSV fixture and pytest parameter name, respectively. |
| `workspace_training_jobs.py`, `workspace_training.py`, `workspace_preparation.py`, and the old curation cleanup | Removed the former alias lookup, feature override, prepared field and copy-then-delete logic. |
| `backend/experiments/evaluate_hierarchical_reranker.py:26`, `backend/experiments/evaluate_role_calibration.py:36` and `:39`, `backend/experiments/evaluate_selective_heldout.py:24` | These out-of-scope Target Intelligence evaluation scripts derive a separate binary outcome from `reviewed_role` within each script. Their reads do not consume QSAR dataset records. |

The archived reconciliation records 31,193 → 30,359 pooled groups, 22,903 Active and 7,456 Inactive, 1,011 Active-to-Inactive transitions and 834 exclusions (646 formerly Active and 188 formerly Inactive). The task changed application ingestion and preparation. The benchmark inputs, cutoff and agreement rules stayed in place, so the archived model evaluations were used as recorded.

**Staging checks for the orchestrator**

1. In a disposable signed-in Study, save two versions under one owning target with `POST /api/target-intelligence/workspaces/{workspaceId}/datasets`. Use Active CCO at pIC50 6.75 with `label=1`, Active OCC at 6.25 and standalone CCN at 6.0. Reverse all three rows in the second version. POST each version's `/curate` and `/prepare` with `task_type=regression` for preparation. Expect one alias in the curation audit, three input observations, response counts of one each at 6.25, 6.75 and 6.0, one collapsed group and zero exclusions. Run the local stored-record fixture for the curated-only path, since the public save route requires raw records.
2. To exercise the hosted regression run, repeat with benzene at pIC50 5.5 as a second scaffold. POST `/training-runs` under the Study with the single prepared dataset ID, `task_type=regression`, `architecture=separate_models`, `model_names=["random_forest"]` and `confirm_training=true`. POST `/training-runs/{runId}/execute` and poll the run detail. Expect `ready_for_review`, four records across the two partitions and one normalized alias in `result_summary.activity_curation`.
3. Save Inactive CCO with `label=1`, Active OCC and Inactive CCN in each order. Expect HTTP 400 from the Study `/curate` route with a conflicting-fields error. In ModelBench, upload `smiles,bioactivity_class,label` with rows `CCO,,1`, `CCN,,0` and `CCC,Active,`. Expect two conversions in the preview and processing audit. Set the explicit class for CCO to Inactive and expect HTTP 400. Repeat both CSV variants in reverse order. Remove the synthetic Study, runs and artifacts.

## 6. Open issues

Hosted verification and the complete standalone frontend build are pending. The worker and web Space share `workspace_training.py`. The worker's prediction feature builder and artifact contract were outside the changed code path.

At task-neutral ingress, a bare binary alias means class. A saved regression run supplies task context for an untyped 0 or 1 with no explicit class, explicit pIC50 or measurement evidence. Use explicit `pIC50` for these numeric values in task-neutral imports.

## 7. Manuscript impact

| Section and affected sentence | Proposed wording |
|---|---|
| `02_implementation_methods.md`, **ModelBench and Machine Learning Methods**. Replace “ModelBench previews and validates uploaded CSV or Excel tables with required columns `smiles` and `bioactivity_class`, using Active and Inactive as labels.” | “ModelBench previews CSV and Excel tables containing SMILES and either activity measurements or a class of Active or Inactive. It converts legacy class aliases during upload, records the conversions, and rejects records whose explicit and legacy class fields disagree.” |
| `02_implementation_methods.md`, **Target Modeling Workspace**. Add the missing response and saved-data policy after “Collection and training can run as background jobs with saved progress and retry and cancellation controls.” | “Study training checks class agreement across selected datasets by owning target and canonical SMILES, using raw observations when available and stored curated evidence otherwise. Dataset ingestion converts legacy response aliases and rejects contradictory class fields. Classification uses `bioactivity_class`. Regression uses each retained finite explicit `pIC50` and the median-derived response from point measurements.” |
| `02_implementation_methods.md`, **Bioactivity Collection and Chemical Curation**. Expand “The workspace preserves raw records and stores curated versions with exclusion summaries.” | “The workspace preserves raw records and stores curated versions with their source measurements and explicit class evidence. Feature preparation reports excluded source observations separately from groups collapsed during curation.” |
