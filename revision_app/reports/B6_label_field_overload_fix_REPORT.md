## 1. Summary

Study curation, preparation and both training loaders now give a binary legacy label the same meaning from stored evidence. Ambiguous `0` and `1` values are rejected with instructions to use an explicit field.  
Contradictions with stored classes or responses fail before features. Preparation counts every observation in a rejected group when the evidence list is parseable.  
Offline benchmark reimport validates and counts aliases before splitting measured and class-only inputs.  
All 310 backend tests and all three loopback Study proxy checks passed. Frontend lint and standalone type checking passed. The production build remains unverified.

## 2. Files changed

- `backend/services/activity_curation.py` resolves aliases from stored evidence or a fixed classification schema, checks contradictions and counts rejected observations.
- `backend/services/dataset_curation.py` uses task-independent Study dataset normalization.
- `backend/services/workspace_preparation.py` selects the task after dataset normalization.
- `backend/services/workspace_training_jobs.py` applies the same validation to raw and curated-only records.
- `backend/experiments/run_benchmark.py` normalizes source rows before splitting them and records the conversion count in the audit.
- `backend/tests/test_workspace_training_jobs.py` covers both binary values and stored contradictions in both row orders and both storage paths.
- `backend/tests/test_workspace_preparation.py` checks exclusion totals for native and JSON-encoded evidence lists.
- `backend/tests/test_benchmark_runner.py` checks accepted and contradictory aliases across CSV and saved JSON reimports.
- `backend/experiments/b1-activity-qualifiers/RESULTS.md` records the local findings.
- `backend/experiments/b1-activity-qualifiers/PROPOSED_TEXT.md` updates the proposed methods wording.
- `revision_app/reports/B6_label_field_overload_fix_REPORT.md` records the changes and checks.

## 3. Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| Study curation, preparation and training | Bare binary values could become classes during curation and numeric responses during raw regression training. | Both values are rejected as ambiguous across Study paths. With an agreeing explicit `pIC50`, both loaders and preparation preserve the response. | `test_study_binary_alias_needs_stored_evidence_in_either_order` |
| Study curation, preparation and training from stored evidence | An alias could contradict a nested class or an existing response and still count as a conversion. | Contradictions with a stored class or response report the conflicting fields before features. The training job fails without creating artifacts. | `test_study_rejects_alias_conflicts_with_stored_evidence_before_features` |
| Study preparation | One malformed class-evidence group and one valid control reported 2 inputs, 1 exclusion and 1 prepared record. | The same fixture reports 3 input observations, 2 exclusions and 1 prepared record in both orders. | `test_preparation_counts_all_rejected_class_observations_in_either_order` |
| Offline benchmark reimport | The class-only frame could pass a contradictory alias through to its output. | Reimport validates both branches, removes accepted aliases and puts the conversion count in the audit. CSV uses the benchmark’s classification schema. Saved Study JSON uses its stored evidence. | `test_offline_reimport_normalizes_and_checks_aliases_in_either_order`, `test_offline_csv_class_schema_resolves_binary_alias_and_preserves_index` |
| ModelBench CSV upload and processing | Its classification schema accepted binary aliases and rejected contradictions with explicit classes. | The same mixed CSV records two conversions, and explicit Inactive CCO with `label=1` returns HTTP 400 in either order. | ModelBench legacy-alias tests in `test_qsarify_contracts.py` |

## 4. Commands run

- From `backend/`, `python -m pytest tests -q` passed **310 tests** with three convergence warnings. I disabled dotenv loading, limited joblib to one worker and disabled pytest caching for the local run. The suite includes the offline benchmark scripts on test fixtures.
- From `backend/`, `python -B tests/run_workspace_curation_proxy.py` passed **3 of 3** checks against loopback Flask and fake storage.
- In a temporary frontend copy with synthetic settings, `pnpm lint --no-cache` and `pnpm exec tsc --noEmit --incremental false` passed. Existing dependencies were present.
- In that copy, `pnpm build` compiled and stopped at Windows `spawn EPERM`. A worker-thread retry passed compilation, lint and type checking, then encountered a Next.js `DataCloneError`. A temporary serialization workaround got past that error and stopped during `/404` prerendering with a Next.js `<Html>` error.
- Scoped `git diff --check` passed for the edited tracked paths.

## 5. Checks

Local checks covered both row orders, raw and curated-only training, validation before feature generation, the exclusion counts, and offline CSV and JSON audits. The archived pooled counts were read from `label_reconciliation.json`. This round used test fixtures for benchmark execution.

Staging checks for the orchestrator after release to staging

1. In a disposable signed-in Study, save two datasets under one target using `POST /api/target-intelligence/workspaces/{workspaceId}/datasets`. Use Active CCO at pIC50 6.75 with `label=1`, Active OCC at 6.25 and standalone CCN at 6.0. Reverse the records for the second dataset. POST each dataset’s `/curate`, then `/prepare` with `{"task_type":"regression"}`. Expect one alias conversion in curation, response counts of one each at 6.25, 6.75 and 6.0, one collapsed group and zero exclusions.
2. Save each of `CCO,label=0` and `CCO,label=1` with `CCN,pIC50=6.0` in both orders. Expect `/curate` to return HTTP 400 and name `bioactivity_class` and `pIC50`. Add matching explicit `pIC50` values to CCO and verify `/curate` and regression `/prepare` succeed. For a hosted training smoke test, add benzene at pIC50 5.5 before saving a corrected version, curate and prepare it, then POST the Study’s `/training-runs` with the prepared dataset ID, `task_type=regression`, `architecture=separate_models`, `model_names=["random_forest"]` and `confirm_training=true`. POST `/training-runs/{runId}/execute` and poll the run detail for `ready_for_review`, three records across the partitions and one alias in `result_summary.activity_curation`. Use the local training-loader test above to replay rejected raw and curated-only inputs. The public run route requires prepared datasets.
3. Submit the contradictions separately with CCN as a valid control. Use flat CCO with Inactive and `label=1`, CCO with empty `activity_measurements` and nested Inactive evidence plus outer `label=1`, and the same class-only envelope with nested Active evidence, outer `pIC50=6.25` and `label=8.5`. Expect HTTP 400 from `/curate` with the conflicting field named. For the malformed-evidence fixture, use empty measurements and a two-entry class list with Active and Unknown for CCO, plus valid Inactive CCN. Expect 3 input observations and 2 exclusions in curation, then 1 prepared record from the retained rows.
4. In ModelBench, upload and process `smiles,bioactivity_class,label` with rows `CCO,,1`, `CCN,,0` and `CCC,Active,`. Expect two conversions. Set CCO’s explicit class to Inactive and expect HTTP 400 on upload. Repeat both variants in reverse order. Remove the synthetic Study, runs, artifacts and upload data.

## 6. Open issues

- Hosted behaviour and the complete standalone frontend build remain unverified. Study preparation after curation reports exclusions among the records it receives. Curation holds the earlier source exclusions.
- Repository-wide whitespace checking flagged existing changes in `revision_app/TASKS.md` and `revision_app/tasks.json`. The scoped check passed.

## 7. Manuscript impact

| Section and affected sentence | Proposed wording |
|---|---|
| **Target Modeling Workspace**, `02_implementation_methods.md`. Add after “Collection and training can run as background jobs with saved progress and retry and cancellation controls.” | “Study curation, preparation and training interpret binary legacy values from stored class or response evidence. Ambiguous or contradictory aliases are rejected. Classification uses `bioactivity_class` and regression uses finite `pIC50` responses. The same validation applies to raw observations and stored curated evidence.” |
| **Bioactivity Collection and Chemical Curation**, `02_implementation_methods.md`. Replace “The workspace preserves raw records and stores curated versions with exclusion summaries.” | “The workspace preserves raw observations and stores curated measurements and explicit class evidence. Curation reports excluded observations and collapsed groups separately. Preparation reports exclusions among the records it receives, counting each observation in a rejected group when its evidence list can be parsed.” |
| **ModelBench and Machine Learning Methods**, `02_implementation_methods.md`. Update the sentence beginning “ModelBench previews and validates uploaded CSV or Excel tables with required columns” and add the missing offline reimport policy. | “ModelBench previews tables containing SMILES and either activity measurements or Active and Inactive classes. ModelBench and the offline benchmark accept binary aliases under their CSV classification schemas and record accepted conversions. Offline reimport checks saved Study records against their stored activity evidence before separating measured and class-only observations.” Verify hosted Excel before naming it here. |
| **ModelBench benchmark and Alzheimer’s disease case study**, `03_results.md`. Carry forward the existing correction to “Median aggregation by target and compound yielded 31,193 records for modelling, comprising 24,560 active and 6,633 inactive records.” | “Qualifier-aware aggregation retained 30,359 target–compound groups, comprising 22,903 Active and 7,456 Inactive groups.” The archived reconciliation also records 1,011 Active-to-Inactive transitions and 834 exclusions. |
