<!-- saved from finalMessage by dispatcher -->

## 1. Summary

B5 fixes the four original examples. The specified Study regression fixture now yields only `[6.0]`, CSV and JSON retain explicit evidence, and ModelBench preserves literal `NA` and `NULL` target IDs.  
The closing verdict is **FAIL**. Training across saved Study datasets can restore an excluded compound and report zero conflicts. Regression can also lose a valid pIC50 solely because its row appears second.  
The archived pooled counts match. I passed 74 targeted backend tests with in-memory storage, plus the browser and loopback checks. The full backend suite and standalone build remain unverified in this read-only environment.

## 2. Files changed

None. The task’s final instruction prohibited file edits. This response is the report for `revision_app/reports/B5_label_invariants_closing_round__verify_REPORT.md`.

## 3. Behaviour before → after

| Endpoint/UI | Before or comparison condition | After, independently observed | Evidence |
|---|---|---|---|
| Study regression, original fixture | At `HEAD`, measured CCO at 100 nM, explicit Inactive OCC and CCN at pIC50 6.0 produced training responses `[6.0, 7.0]` and zero conflicts. | Preparation and training both yielded `[6.0]`. Curation and the training loader counted one conflict covering two observations. **Matches.** | Ran `curate_dataset`, `prepare_workspace_dataset`, `_load_training_inputs` and `_features` against `HEAD` and the working tree. |
| Study training across two saved datasets | Dataset A contains Active CCO, Inactive OCC and an unrelated control. Dataset B contains CCO at 100 nM for the same target. At `HEAD`, classification excluded CCO and counted all three observations in one conflict. | Saving A’s curated rows before training changes the outcome. Classification generated CCO and CCN features with labels `[1, 1]`. With a pIC50 6.0 control, regression generated `[7.0, 6.0]`. **Both training audits reported zero conflicts.** | Passed both `records` and `curated_records` to the real training loader using a fake Study store, matching the fields fetched by `get_training_datasets_for_run`. |
| Study regression, agreeing class observations | At `HEAD`, Active CCO at pIC50 6.25 and Active OCC at 7.25 retained both numerical responses. | Preparation and training retained **6.25 or 7.25 depending on row order**. When only one row supplied pIC50 6.25, putting that row second erased the group’s only regression response. | Reversed the same input rows and compared prepared labels and `_features` output. |
| Study regression, pIC50 for an already excluded structure | Measured CCO at 100 nM and explicit Inactive OCC create a conflict. A separate CCN at pIC50 6.0 is a valid control. | Adding an OCC row at pIC50 5.5 produced `[5.5, 6.0]` in preparation and training while the audit still reported the CCO conflict. The proposed whole-group exclusion claim is too broad. | Ran all four Study functions above with the additional OCC row. |
| Browser CSV and curated JSON reimport | At `HEAD`, browser projection failed on absent `activity_measurements`. Passing the rows directly to the serializer lost CCN on reimport. JSON counted two observations in a three-observation conflict. | At 500 nM, the browser CSV retained Active CCN and counted the two-observation conflict. JSON preserved activity IDs 17 and 18 and counted three observations after adding the opposing measurement. A genuine blank still counted as missing. **Matches.** | Actual `prepareCollection` and `collectionCsv` output, `prepare_benchmark_frame`, and the browser and JSON regression tests. |
| ModelBench upload → process | At `HEAD`, both literal target IDs became missing. One row survived and one false conflict was counted. | CSV and XLSX preserved `NA,NULL,NA`, produced labels `[1, 0, 1]` and counted zero conflicts, with target encoding on and off. The explicit-class-only fixture still produced three rows without an activity audit. **Matches.** | Compared both pandas reads and reran the Flask upload/process tests with in-memory storage. |

## 4. Commands run

- Read the handoff, newest dispatched brief and worker report under `revision_app/`. Ran the requested scoped `git -C . diff -- …` and `git -C . status --porcelain -- …`, inspected the untracked ranking test, and ran scoped `git diff --check`. The whitespace check passed.
- From `backend/`, `python -B -m pytest tests -q -s -p no:cacheprovider` stopped before collection because `tests/conftest.py` could not create its temporary directory. I could not independently confirm the reported **286 passed**.
- Reran **72** relevant curation, collection, Study and ModelBench tests with in-memory sessions, uploads and fixture files. All passed. For XLSX, I generated the fixture in memory with literal relation cells and exercised the application’s Excel reader. Both synthetic benchmark-runner tests also passed, bringing the targeted backend total to **74**.
- `python -B backend/tests/run_workspace_curation_proxy.py` encountered the same temporary-directory restriction. All **3** underlying Node tests passed against loopback Flask with in-memory runtime storage. From `frontend/`, `python -B app/DataCollection/test_collection_csv.py` passed **4** tests and `node app/DataCollection/test_collection_stream.mjs` passed **3**.
- `pnpm exec tsc --noEmit --incremental false` passed in the checkout. `pnpm lint --no-cache` passed in the worker’s existing environment-file-free frontend copy with a matching Next configuration. `pnpm build` in that copy stopped with `EPERM` opening `.next/trace`. Dependencies were already present.

## 5. Checks

VERDICT: FAIL

The report fills all 50 cells of the requested ten-route matrix and documents the class-only ModelBench exception. Its Study tests miss the persisted-dataset case. In particular, `test_study_class_only_conflicts_are_excluded_before_features` supplies raw records without the `curated_records` array that the normal Study workflow saves.

**Required fixes**

1. In `backend/services/workspace_training_jobs.py:98`, the `if raw_measurements:` condition makes training prefer previously filtered `curated_records` when a dataset contains only explicit classes. Use available raw observations from those datasets in the cross-dataset agreement check. Preserve the curated-only fallback for older datasets without raw records. Add a test that actually saves each dataset’s curation output before selecting both. The two-dataset fixture in section 3 must exclude CCO and report **one group, three observations** in both task types.
2. In `backend/services/activity_curation.py:256` and `backend/services/dataset_curation.py:42`, the class-only branch copies `decisive[0]`, and its explicit evidence omits source pIC50 values. Preserve finite numerical responses through class reconciliation so reversing agreeing observations cannot change regression labels. Test both the single finite response paired with a class-only row and the pair of distinct finite responses. Preserve the previous numerical observations unless an explicit aggregation rule is adopted and documented.
3. In `backend/services/dataset_curation.py:49`, the `structural_only` loop appends pIC50 rows without checking whether their owning target and canonical structure were excluded for conflicting evidence. Apply that exclusion before preparation and training. The same-target OCC at 5.5 must be excluded, while unrelated CCN at 6.0 must survive. Update the Study matrix entries and `backend/experiments/b1-activity-qualifiers/PROPOSED_TEXT.md` against these results.

**Scientific counts.** The worker report has no separate “Numbers before → after” table. I independently summed the five target-level transition tables in `label_reconciliation.json`. They give **31,193 → 30,359 groups**, **1,011 Active → Inactive**, and **834 exclusions** comprising 646 formerly Active and 188 formerly Inactive groups. All three recorded input hashes and the reconstructed pooled CSV hash matched. I did not rerun the settled model evaluations.

**Staging checks for the orchestrator after fixes**

1. In a disposable signed-in Study, save two datasets under one owning target. Put Active CCO, Inactive OCC and CCN at pIC50 6.0 in A. Put CCO at `= 100 nM` and benzene at pIC50 6.5 in B. POST each dataset’s `/curate` and `/prepare` routes with regression selected for preparation. POST `training-runs` with both dataset IDs, `confirm_training=true`, `task_type=regression`, `architecture=separate_models` and `model_names=["random_forest"]`. Execute the run and poll its detail. Expect `ready_for_review`, one three-observation conflict in `result_summary.activity_curation`, and **two** total records across the training and test partitions.
2. Save two versions containing Active CCO without pIC50, Active OCC at pIC50 6.25 and unrelated CCN at 6.0. Reverse the first two rows in the second version. Curate and prepare each for regression. Both must retain 6.25 and 6.0. Separately, add OCC at pIC50 5.5 to the original measured-versus-explicit conflict fixture. Preparation must retain only CCN at 6.0.
3. Upload CSV and XLSX tables with columns `smiles,protein_id,standard_value,standard_relation` and rows `CCO,NA,25,=`, `OCC,NULL,20000,=`, `CCN,NA,25,=`. Check the literal IDs in the preview. Process with fingerprints enabled, then repeat with `protein_id` encoding. Expect three feature rows and zero conflicts each time.
4. Replay the synthetic 750 nM collection fixture with explicit Active OCC and unrelated Active CCN in the staging browser. Download the CSV and reimport at 500 nM. Expect only CCN and a two-observation conflict. Repeat the JSON case with explicit IDs 17 and 18 and the opposing measurement. Expect a three-observation conflict. Remove the disposable Study and its artifacts.

## 6. Open issues

The worker’s declared edits fit its allowed paths. The concurrent B3 report claims the ranking test, target-intelligence code and associated documentation. Shared Git status and the dispatch `touchedFiles` snapshot do not establish individual authorship of every dirty path.

A writable full-suite run, a completed standalone build and hosted verification remain outstanding. The web Dockerfile installs `backend/requirements-lock.txt`, which lists neither `openpyxl` nor `xlrd`. Local XLSX success therefore does not establish hosted Excel support. This review made no hosted requests or Supabase writes.

## 7. Manuscript impact

| Manuscript section and affected sentence | Proposed replacement or addition |
|---|---|
| `02_implementation_methods.md`, **Target Modeling Workspace**. The paragraph containing “Candidate review includes task-specific metrics and applicability-domain summaries” omits how saved datasets contribute labels to a training run. | After the fixes and staging check, add “Study training checks measured and explicit class observations across the selected datasets by owning target and canonical SMILES. A conflict excludes that target–compound group before feature generation, and the run summary records the number of affected source observations.” The current cross-dataset result does not support publishing this sentence yet. |
| `02_implementation_methods.md`, **Bioactivity Collection and Chemical Curation**. “The median measurement is calculated before labelling activities of at most 10,000 nM as Active.” | “At the 10,000 nM benchmark cutoff, point measurements supplied numerical values. Lower bounds at or above the cutoff supported Inactive, and upper bounds at or below it supported Active. Groups with conflicting or exclusively inconclusive evidence were excluded. Only point measurements contributed to the median.” |
| Same subsection. “The workspace preserves raw records and stores curated versions with exclusion summaries.” | Add “Curated exports preserve the individual explicit class observations and source measurements used to check agreement when CSV or JSON records are reimported.” Defer a claim that regression preserves all finite pIC50 observations until the row-order test passes. |
| `02_implementation_methods.md`, **ModelBench and Machine Learning Methods**. “ModelBench previews and validates uploaded CSV or Excel tables with required columns `smiles` and `bioactivity_class`, using Active and Inactive as labels.” | “ModelBench accepts CSV tables containing SMILES and either measured activity or explicit Active and Inactive labels. It preserves target identifiers as text. Measured and mixed uploads check agreement by target and canonical SMILES before feature generation. Class-only uploads use the supplied labels.” Include Excel after hosted verification. |
| `03_results.md`, pooled case-study sentence beginning “Median aggregation by target and compound yielded 31,193 records for modelling.” | “Qualifier-aware aggregation retained 30,359 target–compound groups, comprising 22,903 Active and 7,456 Inactive groups.” These are the existing corrected benchmark counts. B5 adds no new scientific evaluation. |