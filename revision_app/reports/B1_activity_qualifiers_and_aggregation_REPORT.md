## 1. Summary

Workspace curation and the offline benchmarks now use the same qualifier-aware endpoint and group measurements by target and curated canonical SMILES.
The corrected pooled run retained 30,359 groups. 1,011 retained labels changed, all from Active to Inactive, and 834 previously labelled groups were excluded.
Random forest balanced accuracy in Table 3 was 0.718 ± 0.004. In Table 4, balanced accuracy fell to 0.517–0.562 across the four targets with both classes.
The public Flask stream and ModelBench upload wiring require the orchestrator’s review in `backend/app.py`.

## 2. Files changed

| Path | Change |
|---|---|
| `backend/services/activity_curation.py` | Added the shared qualifier rule, group aggregation, measurement provenance and exclusion counts. |
| `backend/services/dataset_curation.py` | Applied the rule to workspace curation and returned the policy and counts in the saved summary. |
| `backend/services/workspace_collection_jobs.py` | Preserved and annotated raw ChEMBL measurements and recorded the policy in `collection_config`. |
| `backend/services/workspace_preparation.py` | Used the shared rule on measured records before preparing features and required finite regression responses. |
| `backend/services/target_intelligence_jobs.py` | Included dataset collection configuration when reading training inputs. |
| `backend/services/workspace_training_jobs.py` | Recomputed measured labels from saved raw rows and their cutoff, including for older ready datasets. |
| `backend/services/workspace_training.py` | Selected the response by task and omitted bound-only groups from pIC50 regression. |
| `backend/experiments/collect_case_study.py` | Annotated raw CSV rows with qualifiers and recorded the shared policy in the manifest. |
| `backend/experiments/run_benchmark.py` | Applied the shared rule to activity tables and retained support for class-only inputs. |
| `backend/experiments/run_oecd_validation.py` | Saved training and external curation audits and checked internal scaffold overlap. |
| `backend/experiments/reconcile_activity_labels.py` | Restored qualifiers by validated archive join and counted old-to-new class transitions. |
| `backend/tests/test_activity_curation.py` | Tested cutoff boundaries, invalid inputs, conflicting groups, aggregation and CSV round trips. |
| `backend/tests/test_benchmark_runner.py` | Checked that contradictory labels are excluded and agreeing duplicates collapse. |
| `backend/tests/test_dataset_curation.py` | Checked curated structures and exclusion counts for measured records. |
| `backend/tests/test_target_intelligence_jobs.py` | Checked the dataset query projection with collection configuration. |
| `backend/tests/test_workspace_collection_jobs.py` | Exercised the real merge with a mocked ChEMBL response and an in-memory store. |
| `backend/tests/test_workspace_training_jobs.py` | Checked that a legacy dataset’s raw qualifiers and cutoff override stale training labels. |
| `backend/experiments/b1-activity-qualifiers/pooled_with_relations.csv` | Reconstructed the 42,374-row Table 3 input with `standard_relation`. |
| `backend/experiments/b1-activity-qualifiers/label_reconciliation.json` | Saved snapshot checksums, exclusion counts and label transitions by target. |
| `backend/experiments/b1-activity-qualifiers/benchmark-repeated-scaffold/seed-13/manifest.json` | Saved the seed-13 configuration, curation and split audit. |
| `backend/experiments/b1-activity-qualifiers/benchmark-repeated-scaffold/seed-13/results.json` | Saved seed-13 model metrics, curves and hyperparameters. |
| `backend/experiments/b1-activity-qualifiers/benchmark-repeated-scaffold/seed-42/manifest.json` | Saved the seed-42 configuration, curation and split audit. |
| `backend/experiments/b1-activity-qualifiers/benchmark-repeated-scaffold/seed-42/results.json` | Saved seed-42 model metrics, curves and hyperparameters. |
| `backend/experiments/b1-activity-qualifiers/benchmark-repeated-scaffold/seed-77/manifest.json` | Saved the seed-77 configuration, curation and split audit. |
| `backend/experiments/b1-activity-qualifiers/benchmark-repeated-scaffold/seed-77/results.json` | Saved seed-77 model metrics, curves and hyperparameters. |
| `backend/experiments/b1-activity-qualifiers/benchmark-repeated-scaffold/repeated_summary.json` | Saved across-seed means, sample standard deviations and the majority-class reference. |
| `backend/experiments/b1-activity-qualifiers/bindingdb/target_model_evidence.json` | Saved corrected Table 4 metrics, bootstrap intervals and applicability-domain results. |
| [revision_app/reports/B1_activity_qualifiers_and_aggregation_REPORT.md](<D:/AI Agents/VS Code/Qsarify.com/revision_app/reports/B1_activity_qualifiers_and_aggregation_REPORT.md>) | Recorded the implementation, evaluation and manuscript handoff. |

## 3. Behaviour before → after

| Endpoint or workflow | Before | After | Evidence |
|---|---|---|---|
| Background workspace collection | Stored assay rows with qualifiers and numeric-only provisional labels. | Stores raw qualifiers, a directional row label or exclusion reason, and both policy IDs. | `test_workspace_collection_jobs.py` |
| `POST /api/target-intelligence/dataset-curate` | Standardised structures and kept the input labels and duplicate rows. | Returns one agreeing group per target and curated canonical SMILES, source measurements and exclusion counts. | `test_dataset_curation.py`, `test_activity_curation.py` |
| Workspace preparation and training worker | Used saved class labels, including legacy ones. | Re-evaluates measurement provenance and preserves the collection cutoff. Bound-only groups can supply a class label. Regression requires a point estimate. | `test_activity_curation.py`, `test_workspace_training_jobs.py` |
| Case-study CSV and offline benchmarks | The pooled CSV omitted qualifiers. The runner thresholded medians of point values and bounds together. | Qualifiers survive collection and export. The runner applies the shared rule and can read the serialized measurement list in a curated CSV. | `pooled_with_relations.csv`, `test_activity_curation.py`, per-seed manifests |
| Public Flask stream and direct ModelBench upload | The Flask merge labelled numeric bounds as points. ModelBench trusted uploaded labels. | Direct Flask handlers retain their legacy behavior in this patch. B2’s working-tree browser results route calls the shared service. | `backend/app.py`, `frontend/app/DataCollection/results/route.ts` |

**Policy.** `directional_bounds_v1` treats `=` and `~` as finite positive point measurements and labels values at or below the configured cutoff Active. A `>` or `>=` bound supports Inactive at or above the cutoff and is inconclusive below it. An inclusive lower bound exactly at the cutoff is handled as Inactive by policy. A `<` or `<=` bound supports Active at or below the cutoff and is inconclusive above it. Missing, non-positive, non-finite or unusable activities and unknown ChEMBL qualifiers are excluded and counted. Generic numeric tables without either a qualifier column or assay provenance keep compatibility by treating their values as points. `target_canonical_smiles_agreement_exact_median_v1` groups by target and RDKit-curated canonical SMILES, excludes groups with opposing decisive labels or no decisive label, and takes the median of `=` and `~` measurements in retained groups. Bounds never enter the median. Bound-only groups carry their class and source qualifiers with an empty point estimate and pIC50.

**Dataset counts.** Rows passing filters include inconclusive bounds with valid structures. Rows in retained groups exclude measurements in groups removed for conflict or lack of decisive evidence. Label changes are counted on shared target–canonical SMILES keys.

| Count | Table 3 pooled ChEMBL | Table 4 ChEMBL before splitting | Table 4 BindingDB |
| --- | --- | --- | --- |
| Input activity rows | 42,374 → 42,374 | 43,968 → 43,968 | 313 → 313 |
| Rows passing activity and structure filters | 42,199 → 42,197 | 43,793 → 43,791 | 313 → 313 |
| Rows in retained groups | 42,199 → 39,162 | 43,793 → 40,345 | 313 → 311 |
| Groups used for modelling or external evaluation | 31,193 → 30,359 | 31,711 → 30,733 | 310 → 309 |
| Active groups | 24,560 → 22,903 | 24,895 → 23,161 | 147 → 146 |
| Inactive groups | 6,633 → 7,456 | 6,816 → 7,572 | 163 → 163 |
| Active → Inactive | 1,011 | 1,012 | 0 |
| Inactive → Active | 0 | 0 | 0 |
| Previously labelled groups excluded | 834 | 978 | 1 |
| Conflicting groups excluded | 0 → 342 | 0 → 484 | 0 → 1 |
| Inconclusive-only groups excluded | 0 → 490 | 0 → 492 | 0 → 0 |

| Target | Pooled A → I | Pooled A excluded | Pooled I excluded | Table 4 ChEMBL A → I | Table 4 ChEMBL A excluded | Table 4 ChEMBL I excluded |
| --- | --- | --- | --- | --- | --- | --- |
| AChE | 232 | 99 | 40 | 232 | 108 | 65 |
| BACE1 | 177 | 114 | 89 | 177 | 114 | 89 |
| COX-2 | 192 | 104 | 36 | 192 | 171 | 50 |
| MAO-B | 365 | 245 | 22 | 366 | 245 | 51 |
| VISFATIN | 45 | 84 | 1 | 45 | 84 | 1 |

**Table 3 values, before → after.** Means ± sample SD across seeds 13, 42 and 77.

| Model | Accuracy | Balanced accuracy | F1 | MCC | ROC-AUC | PR-AUC |
| --- | --- | --- | --- | --- | --- | --- |
| Logistic regression | 0.813 ± 0.016 → 0.798 ± 0.001 | 0.663 ± 0.011 → 0.667 ± 0.008 | 0.886 ± 0.012 → 0.874 ± 0.000 | 0.374 ± 0.022 → 0.385 ± 0.009 | 0.820 ± 0.011 → 0.831 ± 0.003 | 0.943 ± 0.009 → 0.941 ± 0.004 |
| Random forest | 0.855 ± 0.016 → 0.846 ± 0.005 | 0.695 ± 0.014 → 0.718 ± 0.004 | 0.913 ± 0.011 → 0.905 ± 0.003 | 0.502 ± 0.028 → 0.532 ± 0.010 | 0.891 ± 0.010 → 0.896 ± 0.002 | 0.966 ± 0.006 → 0.963 ± 0.001 |
| Gradient boosting | 0.820 ± 0.020 → 0.800 ± 0.003 | 0.594 ± 0.011 → 0.612 ± 0.013 | 0.896 ± 0.013 → 0.881 ± 0.001 | 0.328 ± 0.043 → 0.345 ± 0.033 | 0.828 ± 0.020 → 0.828 ± 0.010 | 0.947 ± 0.010 → 0.940 ± 0.001 |
| Majority-class baseline | 0.792 ± 0.016 → 0.763 ± 0.006 | 0.500 → 0.500 | 0.884 ± 0.010 → 0.865 ± 0.004 | 0.000 → 0.000 | 0.500 (reference) → 0.500 (reference) | 0.792 ± 0.016 → 0.763 ± 0.006 |

**Table 4 values, before → after.** MCC and ROC-AUC intervals are the 95% percentile bootstrap intervals. An em dash marks the manuscript’s one-class omission convention.

| Target | n | Active | Prevalence | Balanced accuracy | Specificity | MCC (95% CI) | ROC-AUC (95% CI) | PR-AUC | In-domain coverage |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| AChE | 115 → 115 | 35 → 35 | 0.304 → 0.304 | 0.629 → 0.562 | 0.400 → 0.438 | 0.253 (0.094–0.387) → 0.116 (−0.060–0.289) | 0.775 (0.672–0.865) → 0.654 (0.548–0.757) | 0.675 → 0.538 | 0.209 → 0.217 |
| BACE1 | 108 → 108 | 77 → 77 | 0.713 → 0.713 | 0.584 → 0.558 | 0.258 → 0.194 | 0.219 (0.018–0.436) → 0.166 (−0.044–0.371) | 0.785 (0.698–0.866) → 0.818 (0.738–0.893) | 0.918 → 0.932 | 0.602 → 0.620 |
| COX-2 | 36 → 35 | 18 → 17 | 0.500 → 0.486 | 0.528 → 0.526 | 0.056 → 0.111 | 0.169 (0.000–0.319) → 0.093 (−0.239–0.354) | 0.576 (0.386–0.749) → 0.479 (0.284–0.669) | 0.597 → 0.489 | 0.389 → 0.400 |
| MAO-B | 45 → 45 | 11 → 11 | 0.244 → 0.244 | 0.568 → 0.517 | 0.500 → 0.853 | 0.117 (−0.189–0.400) → 0.041 (−0.229–0.357) | 0.631 (0.432–0.816) → 0.787 (0.645–0.910) | 0.339 → 0.426 | 0.200 → 0.578 |
| VISFATIN | 6 → 6 | 6 → 6 | 1.000 → 1.000 | — → — | — → — | — → — | — → — | — → — | 1.000 → 1.000 |

## 4. Commands run

- `python -m pytest backend/tests -q -p no:cacheprovider --tb=short` with `PYTHONPATH` including `backend`, dotenv loading disabled and `LOKY_MAX_CPU_COUNT=1` for Windows pipe restrictions. 236 passed with three logistic-regression convergence warnings.
- `pnpm lint` passed on a temporary frontend snapshot copied without environment files. `pnpm exec tsc --noEmit` also passed. The ordinary `pnpm build` compiled and then hit `spawn EPERM` at type checking. A scratch-only worker-thread retry passed type checks and page-data collection, then hit `DataCloneError` during static page generation.
- `python backend/experiments/reconcile_activity_labels.py --pooled <pooled CSV> --provenance <ChEMBL provenance CSV> --external <article-disjoint BindingDB CSV> --output backend/experiments/b1-activity-qualifiers` reconstructed and reconciled the inputs. The exact paths and hashes are in `label_reconciliation.json`.
- `python backend/experiments/run_repeated_benchmark.py --input backend/experiments/b1-activity-qualifiers/pooled_with_relations.csv --output backend/experiments/b1-activity-qualifiers/benchmark-repeated-scaffold --seeds 13,42,77 --models LogisticRegression,RandomForestClassifier,GradientBoostingClassifier --one-hot-column target_name --split-strategy scaffold` completed.
- `python backend/experiments/run_oecd_validation.py --input <ChEMBL provenance CSV> --external-input <article-disjoint BindingDB CSV> --output backend/experiments/b1-activity-qualifiers/bindingdb --seed 42` completed. VISFATIN remained single-class externally.
- `git diff --check -- backend/services backend/experiments backend/tests docs/target-intelligence revision_app/reports` passed.

## 5. Checks

- The archive join matched all 42,374 rows one-to-one by target name and activity ID and compared molecule IDs, values and units. Runs used Python 3.12.0, RDKit 2026.03.1, pandas 3.0.3, NumPy 2.4.4 and scikit-learn 1.8.0. All three scaffold splits had zero train–test overlap and matched the archived model parameters and configuration. All five target-specific internal splits had zero scaffold overlap. The BindingDB input checksums, model configuration and 2,000-replicate bootstrap matched the archive. The pooled and external-training ChEMBL inputs each recorded 46 missing activities, nine non-positive activities and two unsupported qualifiers.
- Staging workspace smoke test for the orchestrator. In a disposable Study with a synthetic target, save a dataset via `POST /api/target-intelligence/workspaces/{workspaceId}/datasets` using six nM rows. Use CCO `> 10000`, CCN `<= 10000`, CCC `= 100`, CCC `> 10000`, COC with a null value and CCCl `= 0`, with the cutoff set to 10,000. Call `POST .../datasets/{datasetId}/curate`. Assert two curated rows, CCO Inactive and CCN Active, both with null pIC50. Assert one conflicting group, one missing value and one non-positive value. Inspect the persisted source measurements and curation policy. The local worker regression test separately covers a legacy saved cutoff of 500 nM.
- Staging collection and export smoke test for the orchestrator. Use a stubbed upstream ChEMBL response carrying that fixture for a staging-only workspace collection job. Verify the saved raw six rows and policy IDs. Exercise B2’s `GET /DataCollection/results?uniprot_id=P43490&activity_type=IC50&threshold=10000` with the same stub. Confirm its terminal SSE result contains the two curated groups. Export the CSV, parse it, and check both qualifiers and the `activity_measurements` JSON. After the Flask upload integration lands, upload the raw six-row CSV to ModelBench and verify only the two supported classes reach feature generation. Delete all synthetic records and artifacts after the checks.

## 6. Open issues

- Direct Flask collection still labels raw rows in `process_and_merge_data`. Route it through `annotate_activity_rows`, passing the alternate relation where supplied. ModelBench’s `process_data` still trusts the uploaded `bioactivity_class`. Apply shared activity curation there when the input contains measurements and keep the class-only path for user-labelled files. Both entry points are in the task’s read-only `backend/app.py`.
- Workspace curation requests from the current Next.js route contain only rows. Older datasets that store a non-default cutoff solely in `collection_config` need that cutoff forwarded for review summaries. The training worker loads the saved cutoff directly.
- The corrected evidence covers Tables 3 and 4. Figure 4 needs regeneration. Stratified random splits, sensitivity analyses, response permutation, cross-target stress tests, pooled applicability-domain diagnostics, the bundled predictor and the docking-linked predictor have no corrected results from these runs.

## 7. Manuscript impact

**`00_front_abstract.md`, Results**

- “In the pooled Alzheimer’s disease case study, random forest achieved balanced accuracy of 0.695 ± 0.014 (mean ± SD) across repeated scaffold-disjoint splits, compared with 0.500 for the majority-class baseline.” → “In the pooled Alzheimer’s disease case study, random forest achieved balanced accuracy of 0.718 ± 0.004 (mean ± SD) across repeated scaffold-disjoint splits, compared with 0.500 for the majority-class baseline.”
- “In independent retrospective BindingDB testing of separate fixed target-specific models, balanced accuracy ranged from 0.528 to 0.629 for targets with both classes represented.” → “In independent retrospective BindingDB testing of separate target-specific models trained with qualifier-aware labels, balanced accuracy ranged from 0.517 to 0.562 for targets with both classes represented.”

**`02_implementation_methods.md`, Bioactivity Collection and Chemical Curation**

- Table 2 Data Collection output “Streamed progress, activity and molecule identifiers, standard values and units, canonical SMILES, physicochemical properties, and drug- and lead-likeness flags” → “Streamed progress, activity and molecule identifiers, standard values, units and relation qualifiers, canonical SMILES, physicochemical properties, and drug- and lead-likeness flags.” Review the browser entry against B2 on staging.
- “Positive finite activity measurements with valid curated structures are grouped by target and canonical SMILES.” → “Positive finite activity measurements with supported relation qualifiers and valid structures were grouped by target and RDKit-curated canonical SMILES.”
- “The median measurement is calculated before labelling activities of at most 10,000 nM as Active.” → “At the 10,000 nM cutoff, equality and approximate measurements contributed their numeric class, lower bounds at or above the cutoff supported Inactive, and upper bounds at or below it supported Active. Groups with conflicting or inconclusive-only evidence were excluded. The median used point measurements, and groups supported solely by censoring bounds received a class label with no point estimate.”
- “The workspace preserves raw records and stores curated versions with exclusion summaries.” → “The workspace preserves source relation qualifiers, records the qualifier and aggregation policies with curated datasets, and reports exclusions for unusable rows and conflicting or inconclusive-only groups.”

**`03_results.md`, ModelBench benchmark and Alzheimer’s disease case study**

- “Of 42,374 ChEMBL input records, 42,199 passed filtering for positive activity and valid curated structures.” → “Of 42,374 ChEMBL input records, 42,197 had usable activities, supported qualifiers and valid structures. These included bounds that remained inconclusive at the cutoff.”
- “Median aggregation by target and compound yielded 31,193 records for modelling, comprising 24,560 active and 6,633 inactive records.” → “Qualifier-aware aggregation yielded 30,359 target–compound records for modelling, comprising 22,903 Active and 7,456 Inactive groups. 1,011 previously Active groups became Inactive and 834 previously labelled groups were excluded.”
- “Random forest achieved balanced accuracy of 0.695 ± 0.014 and MCC of 0.502 ± 0.028.” → “Random forest achieved balanced accuracy of 0.718 ± 0.004 and MCC of 0.532 ± 0.010.”
- “Always predicting the active class yielded accuracy of 0.792 ± 0.016 and balanced accuracy of 0.500.” → “Always predicting the active class yielded accuracy of 0.763 ± 0.006 and balanced accuracy of 0.500.”
- Replace the Table 3 cells with the corrected values above and regenerate Figure 4 from `repeated_summary.json`. The original caption’s protocol and reference definitions apply to the regenerated figure.

**`03_results.md`, Sensitivity analyses and Cross-target stress test**

- “With stratified random splits across the same seeds, random forest yielded accuracy of 0.889 ± 0.001, balanced accuracy of 0.788 ± 0.002, MCC of 0.646 ± 0.003, ROC-AUC of 0.933 ± 0.006 and PR-AUC of 0.977 ± 0.003.” and “These results show how the choice of split affects the estimates.” → “Stratified random splits were evaluated on the original numeric-median labels. The qualifier-aware evaluation used scaffold-disjoint splits.” If the old results are retained, identify them as historical.
- “A separate scaffold-disjoint analysis at seed 42 varied the activity threshold (5,000, 10,000 and 25,000 nM), feature blocks, target encoding and training-only SMOTE–Tomek resampling.” → “An archived scaffold-disjoint sensitivity analysis at seed 42 varied the cutoff, feature blocks, target encoding and training-only SMOTE–Tomek resampling using numeric-median labels.”
- “A leave-one-target-out stress test used the same deduplicated ChEMBL data.” → “The archived leave-one-target-out stress test used the original numeric-median ChEMBL labels.”
- “Balanced accuracy ranged from 0.528 to 0.564 and MCC from 0.094 to 0.208 (Additional file 3, Table S2).” and “The active fraction varied across targets, and the highest F1 occurred for the target with the highest active fraction.” → “Under the original labelling rule, balanced accuracy ranged from 0.528 to 0.564 and MCC from 0.094 to 0.208 (Additional file 3, Table S2). The highest F1 occurred for the target with the highest active fraction under that rule.”

**`03_results.md`, Independent external evaluation, Applicability-domain coverage and Scope of the case-study data**

- “The target-specific models used a separate ChEMBL snapshot with article provenance.” → “The target-specific models were refitted from a separate ChEMBL snapshot with article provenance using the same qualifier-aware curation and grouping rule.”
- “The evaluation retained exact IC₅₀ values for matched human UniProt target chains.” → “The evaluation used exact IC₅₀ measurements for matched human UniProt target chains and applied the same rule for excluding groups with conflicting labels.” Replace the Table 4 cells above.
- “In-domain coverage across targets ranged from 0.618 to 0.964 in the seed-42 scaffold diagnostics.” → “In-domain coverage ranged from 0.618 to 0.964 in the archived seed-42 diagnostics using the original numeric-median labels.”
- “In the independent external evaluation (BindingDB), balanced accuracy across similarity strata was non-monotonic or too sparsely supported to establish a pattern.” → “In the corrected BindingDB evaluation, balanced accuracy across similarity strata varied by target. The smallest stratum contained five records.”
- “The archived ChEMBL input and collection manifest define the scope of the pooled benchmark.” → “The pooled benchmark used the original ChEMBL input joined to the provenance snapshot by target and activity ID.”
- “Pooled labels reflect the reported activity values and the operational threshold.” → “Pooled labels reflect the reported activity values, their qualifiers and agreement at the operational cutoff.”
- “Assay conditions, qualifiers, stereochemistry, mixtures and measurement uncertainty can limit comparability across records.” → “Assay conditions, stereochemistry, mixtures and residual measurement uncertainty can limit comparability across records after applying the qualifier rule.”

**`04_discussion_conclusion.md`, Discussion and Conclusions**

- “The pooled labels used an operational activity threshold and median aggregation across heterogeneous ChEMBL assays, which leaves differences in assay conditions and measurement uncertainty unresolved.” → “The pooled labels used qualifier-aware agreement at an operational activity cutoff, with medians calculated from point measurements. Assay heterogeneity and measurement uncertainty still affect comparability.”
- “The leave-one-target-out stress test provided limited evidence for transfer to another target.” → “The archived leave-one-target-out stress test using numeric-median labels provided limited evidence for transfer to another target.”
- “In the pooled Alzheimer’s disease case study, random forest achieved a balanced accuracy of 0.695 ± 0.014 (mean ± sample standard deviation) on repeated scaffold-disjoint splits, compared with 0.500 for the majority-class baseline.” → “In the pooled Alzheimer’s disease case study, random forest achieved balanced accuracy of 0.718 ± 0.004 (mean ± sample standard deviation) on repeated scaffold-disjoint splits, compared with 0.500 for the majority-class baseline.”
- “In the retrospective BindingDB evaluation of separate fixed target-specific models, balanced accuracy ranged from 0.528 to 0.629 for targets with both classes represented.” → “In the retrospective BindingDB evaluation of the refitted target-specific models, balanced accuracy ranged from 0.517 to 0.562 for targets with both classes represented.”
- “A separate leave-one-target-out test on the ChEMBL data provided limited evidence for cross-target transfer.” → “The archived leave-one-target-out test using numeric-median labels provided limited evidence for cross-target transfer.”

**`supp_S2_reproducibility_map.md` and `supp_S4_additional_tables.md`**

- “The pooled input has SHA-256 `8a06f0d7b0eb66417eeffb1def27da0404698f7d8a64f92f1dc88baa85bc6529`.” → “The original pooled input was joined to the provenance snapshot by target and activity ID. The resulting qualifier-bearing input has SHA-256 `077c04118f4a0c0d2ac63b21c3007eab06bc32a120eabc124522ac8ad97587ae`.” Link `pooled_with_relations.csv`, the reconciliation manifest and `backend/services/activity_curation.py`.
- “Per-seed configurations, software versions, and metrics for scaffold and random splits, plus grids and selection settings for optional ModelBench tuning” → “Corrected scaffold runs record per-seed configurations, software versions and metrics under `backend/experiments/b1-activity-qualifiers/benchmark-repeated-scaffold/`. Random-split results and tuning settings remain in the project archive.”
- “Sensitivity analyses, response permutation, cross-target stress tests, per-target metrics, and applicability-domain and calibration diagnostics” → “Archived sensitivity, permutation, cross-target, per-target applicability-domain and calibration diagnostics use the original numeric-median labels.”
- “The target-specific evaluation results are archived with the audit.” → “The original overlap audit is archived. The corrected target-specific results are in `backend/experiments/b1-activity-qualifiers/bindingdb/target_model_evidence.json`.”
- “Leave-one-target-out stress test using seed 42.” → “Archived leave-one-target-out stress test using seed 42 and the original numeric-median labels.” Qualify the existing Table S2 cells with this caption or replace them after a corrected rerun.
