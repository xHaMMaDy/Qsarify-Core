Follow-up to B5_label_invariants_closing_round (report: revision/reports/B5_label_invariants_closing_round_REPORT.md). An independent cross-check found the issues below. Fix every item exactly, rerun the affected scripts and checks, and update RESULTS.md / PROPOSED_TEXT.md accordingly. Small task: do not start new analyses.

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
## Scope note from the orchestrator

Your matrix was accepted: all 50 cells filled, the ModelBench class-only exception documented, 286 backend tests passing. The three items are gaps inside the Study-route cells of that matrix, so they are in scope. Fix them and update the Study entries and `PROPOSED_TEXT.md` to match the results.

Item 2 is the one that matters most. If reversing the order of two agreeing observations can change a regression label, the pipeline is order-dependent, and order-dependence in a label is the same class of defect the whole B-series exists to remove. Preserve the finite numerical responses through class reconciliation. Do not invent an aggregation rule to paper over it: if you need one, state it explicitly in the report and in `PROPOSED_TEXT.md` so it can reach the Methods.

**Fallback, and it is a legitimate answer.** If a Study path carrying both measured and class-only evidence cannot be made to satisfy "opposing labels for one target and structure never both reach features" cleanly, then reject that mixed input with an error a user can understand, and record the choice in the matrix. A refusal the user sees beats a silent reconciliation nobody can audit.

The scientific counts are settled and were reproduced again from `label_reconciliation.json`: 31,193 → 30,359 groups, 1,011 Active to Inactive, 834 exclusions (646 formerly Active, 188 formerly Inactive). Do not re-run the model evaluations unless a fix of yours changes a retained row or a label in the pooled, target-specific or BindingDB inputs.

Another worker holds `frontend/app/TargetIntelligence/`. Do not touch it.
