<!-- saved from finalMessage by dispatcher -->

## 1. Summary

The worker’s three named Study fixtures reproduce, including the saved two-dataset conflict covering one group and three observations.  
The broader label invariant still fails. A legacy `label` field can make curated-only regression depend on row order and can restore a compound that classification curation excluded.  
All reported pooled counts, all four file hashes, and all three reconciliation tables matched independently.

## 2. Files changed

No files were changed by this verification. The report is returned here because the final task instruction required a read-only review.

The worker’s seven declared implementation, test, and experiment files were within scope, as was its report. The project-wide Git status also contained queue files and earlier-round work. The shared status and dispatch snapshot do not establish who edited each dirty path.

## 3. Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| Study training with two saved datasets | Selecting the filtered copy could restore measured CCO from the other dataset. | Both task types exclude CCO and record one conflict covering three observations. Regression reaches `ready_for_review` with one training and one test record. Classification records the audit and fails because the controls have no class. | Replayed both cases of `test_study_training_rechecks_raw_observations_from_two_saved_datasets` with in-memory artifact storage. |
| Study regression with agreeing explicit classes | The representative row could determine which pIC50 survived. | The brief’s fixtures retain 6.25 alone or both 6.25 and 6.75, plus CCN at 6.0, in either order. **The curated-only fallback still fails when a source row also carries `label=1`.** | Direct `curate_dataset` → `_load_training_inputs` → `_features` replay. CCO first yielded `[1.0, 1.0, 6.0]`. OCC first yielded `[6.25, 6.75, 6.0]`. Preparation returned the correct values both times. |
| Study regression with a standalone response in a conflicting group | OCC at pIC50 5.5 could survive the CCO/OCC conflict. | OCC at 5.5 is excluded. CCN at 6.0 survives. The audit counts the two observations that supplied class evidence. | `test_study_regression_conflict_is_excluded_before_preparation_and_training` and direct service replay. |
| Study classification when `label` and `bioactivity_class` disagree | Curation excludes Inactive CCO paired with Active OCC. | With `label=1` also present on Inactive CCO, raw training changes its class to Active. Training emits CCO and reports zero conflicts. | Direct replay with an unrelated Inactive CCN control. Curation retained only CCN with one conflict. Training produced labels `[1, 0]`. |
| Flask preparation summary | Two agreeing source responses collapse into one curated group. | When both responses are expanded again, direct preparation can report three inputs, three prepared records, and **one excluded record**, even though all three responses reached features. | `prepare_workspace_dataset` on CCO at 6.75, OCC at 6.25, and CCN at 6.0. |

## 4. Commands run

- Read the newest dispatched brief and worker report under `revision_app/`. Ran the requested scoped `git diff` and `git status --porcelain`, inspected project-wide status, and ran `git diff --check`. The whitespace check passed.
- Attempted the full backend pytest suite and `python -B tests/run_workspace_curation_proxy.py`. Both stopped before executing tests because no writable temporary directory was available. The worker’s **291-test** and **three-proxy-test** totals remain independently unconfirmed.
- Ran **33 activity-curation tests** with unused web-model imports isolated, **eight training service tests**, and **six tests** using the repository’s curate and prepare handlers in an isolated Flask app. All passed. Separately replayed both saved-dataset job tests with the real trainer, fake store, and in-memory artifact I/O. Both passed.
- `python -B app/DataCollection/test_collection_csv.py` passed **4/4**. `node app/DataCollection/test_collection_stream.mjs` passed **3/3**. The project’s Next lint command passed with environment-file loading disabled and an unused cache location. `pnpm exec tsc --noEmit --incremental false` passed. The standalone build requires writable output and was not independently completed.
- Summed the five target transition tables without using their `Total` row. Then reran `restore_qualifiers` and `reconcile` in memory with the archived package versions. All three input hashes matched. The reconstructed 42,374-row CSV matched its archived digest. The complete pooled, ChEMBL training, and BindingDB reconciliation tables matched.

## 5. Checks

VERDICT: FAIL

The scientific numbers match. **31,193 → 30,359** pooled groups were retained, with **1,011 Active → Inactive** and **834 exclusions** comprising 646 formerly Active and 188 formerly Inactive groups. The corrected class totals are 22,903 Active and 7,456 Inactive.

The following fixes are required before closing B5.

1. **Curated-only regression.** `activity_curation.py:283` copies the representative row, including `label`. The class-only branch returns before the `label` removal at line 301. `workspace_training_jobs.py:147` passes that field to `_features`, which gives it precedence over pIC50. Remove the stale representative label from reconciled regression feature rows. Preserve the legacy numeric fallback for records whose only legitimate regression response is `label`. Test both row orders with Active CCO at 6.75 carrying `label=1`, Active OCC at 6.25, and CCN at 6.0. Both raw and curated-only training must use `[6.25, 6.75, 6.0]`.
2. **Classification conflict.** `workspace_training_jobs.py:129` overwrites an explicit class from a binary `label`. Use the numeric alias only when the explicit class is absent, or reject inconsistent fields with a clear error. Add the Inactive CCO/`label=1`, Active OCC, Inactive CCN fixture. Training must exclude CCO and report the conflict, or reject the contradictory input before features.
3. **Preparation audit.** `workspace_preparation.py:31` calculates exclusions from the number of collapsed groups before expanding finite responses. Count excluded source observations separately from group collapse. Add a direct preparation assertion that three retained responses produce zero exclusions.

**Staging checks for the orchestrator after correction**

1. In a disposable signed-in Study, use `POST /api/target-intelligence/workspaces/{workspaceId}/datasets` to save two datasets under one owning target. Put Active CCO, Inactive OCC, and CCN at pIC50 6.0 in A. Put CCO at `= 100 nM` and benzene at pIC50 6.5 in B. POST each dataset’s `/curate` and `/prepare` with regression selected. POST `training-runs` with both IDs, `confirm_training=true`, `architecture=separate_models`, and `model_names=["random_forest"]`. POST `training-runs/{runId}/execute` and poll its detail. Regression must reach `ready_for_review` with a 1/1 split and conflict counts of 1/3. Repeat for classification and verify the same audit on the failed run.
2. Repeat the two row orders and contradictory-label fixture above. Check preparation and training separately. Include a curated-only fixture in the worker integration test. The normal Study save route requires nonempty raw records. Also verify that adding standalone OCC at 5.5 to measured Active CCO and explicit Inactive OCC leaves only CCN at 6.0.
3. Upload CSV and XLSX fixtures with `smiles,protein_id,standard_value,standard_relation` and rows `CCO,NA,25,=`, `OCC,NULL,20000,=`, and `CCN,NA,25,=`. Confirm the literal IDs in preview and three feature rows with zero conflicts, both with and without `protein_id` encoding.
4. Replay the synthetic 750 nM CCO collection with explicit Active OCC and unrelated Active CCN. Export at 10,000 nM and reimport at 500 nM. Expect only CCN and a two-observation conflict. Repeat the JSON case with two explicit source IDs, 17 and 18, and the opposing measurement. Expect a three-observation conflict. Remove the disposable Study and artifacts.

## 6. Open issues

The full backend suite, loopback proxy suite, standalone build, and hosted checks remain outstanding for this review. Hosted Excel support also remains unverified. The web Dockerfile installs `backend/requirements-lock.txt`, which lists neither `openpyxl` nor `xlrd`. No hosted requests or Supabase writes were made.

## 7. Manuscript impact

| Section and affected sentence | Proposed wording |
|---|---|
| `02_implementation_methods.md`, **Target Modeling Workspace**, before “Candidate review includes task-specific metrics and applicability-domain summaries.” | After the fixes and staging check, add “Study training checks class agreement across selected datasets by owning target and canonical SMILES, using raw observations when available and saved curated evidence otherwise. Conflicts exclude the group before feature generation. Regression uses each retained explicit pIC50 as a separate response.” The current curated-only counterexample prevents making the final claim across all supported inputs. |
| `02_implementation_methods.md`, **Bioactivity Collection and Chemical Curation**, “The workspace preserves raw records and stores curated versions with exclusion summaries.” | “The workspace retains raw records. Curated records preserve source measurements and explicit class observations, including their finite pIC50 values. Conflict counts report the observations used in the agreement check.” |
| Same subsection, “The median measurement is calculated before labelling activities of at most 10,000 nM as Active.” | “At the 10,000 nM cutoff, point measurements at or below the cutoff supported Active. Lower bounds at or above the cutoff supported Inactive, and upper bounds at or below it supported Active. Conflicting or exclusively inconclusive groups were excluded. Only point measurements contributed to the median.” |
| `03_results.md`, **ModelBench benchmark and Alzheimer’s disease case study**, the two sentences reporting 42,199 filtered records and 31,193 modelling records. | “Of 42,374 ChEMBL input records, 42,197 passed the qualifier-aware activity and structure filters. Aggregation retained 30,359 target–compound groups, comprising 22,903 Active and 7,456 Inactive groups.” These are the reproduced archived results. |