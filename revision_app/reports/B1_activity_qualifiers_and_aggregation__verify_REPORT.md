<!-- saved from finalMessage by dispatcher -->

## 1. Summary

The corrected pooled benchmark retained 30,359 target–compound groups. I independently reproduced all 1,011 Active → Inactive changes and all 834 exclusions from the archived inputs.  
Every before-and-after metric in the worker’s Tables 3 and 4 matched the saved evaluation outputs at the reported precision.  
B1 fails its every-route requirement. Direct Flask collection and ModelBench still accept incorrect labels. I also reproduced loss of a saved cutoff, loss of valid class-only rows, and aggregation across different assay endpoints.

## 2. Files changed

None during verification. The final instruction, “Do not edit any file,” and the read-only workspace prevented saving `revision_app/reports/B1_activity_qualifiers_and_aggregation__verify_REPORT.md`. This response is the report.

The B1 implementation and evidence files listed in the worker’s report fall within its allowed paths. The concurrent B2 report accounts for the dirty Data Collection frontend files. Git also showed task-queue changes. An uncommitted shared worktree does not establish authorship of those changes.

## 3. Behaviour before → after

| Endpoint/UI or evaluation | Before | After | Evidence |
|---|---|---|---|
| Background workspace collection and curation | A numeric bound could receive a point label and pIC50. | `> 10000 nM` at a 10,000 nM cutoff produces Inactive with null pIC50. Source qualifiers and policy IDs survive collection. | In-memory collection test using the actual merge function, plus qualifier and provenance tests |
| Direct `GET /api/chembl-data-stream` | Numeric-only classification | Still returns Active and pIC50 5.0 for `> 10000 nM`, and Inactive for a missing value. A qualifier supplied only in `relation` is lost. | Executed `process_and_merge_data` from `backend/app.py` on three synthetic records and traced its return to the terminal stream event |
| ModelBench `/upload` and `/process-data` | Required and trusted the uploaded class | Still rejects measurement-only files at upload and maps supplied classes directly to training labels. | `backend/app.py` lines 3241, 3314 and 3394 |
| Workspace export → offline benchmark | The benchmark used its configured cutoff. | Default reimport overrides a saved 500 nM cutoff. Workspace retained `CCO > 500` and `CCN = 750` as Inactive. The benchmark dropped CCO and labelled CCN Active. | In-memory round trip through `curate_dataset` and `prepare_benchmark_frame` |
| Workspace curation of mixed records | Structure curation retained a valid class-only row. | Adding one measured row drops the class-only row during curation. Direct feature preparation retains both. | Two-row fixture passed to `curate_dataset` and `prepare_workspace_dataset` |
| Training across datasets for one target | The loader passed individual records onward. | The shared grouping code combined 25 nM Ki and 100 nM IC50 into a 62.5 nM record marked Ki. Neither source measurement retained its endpoint type. | Synthetic call to `curate_dataset` and inspection of `_load_training_inputs` |

I recalculated the counts below from the three archived CSVs using the archived RDKit version, the project’s structure standardizer, and an independent implementation of the old median and new qualifier rules.

| Dataset | Rows passing filters | Rows in retained groups | Groups | Active | Inactive | Active → Inactive | Previously labelled groups excluded |
|---|---:|---:|---:|---:|---:|---:|---:|
| Table 3 pooled ChEMBL | 42,199 → 42,197 | 42,199 → 39,162 | 31,193 → 30,359 | 24,560 → 22,903 | 6,633 → 7,456 | 1,011 | 834 |
| Table 4 training ChEMBL | 43,793 → 43,791 | 43,793 → 40,345 | 31,711 → 30,733 | 24,895 → 23,161 | 6,816 → 7,572 | 1,012 | 978 |
| Table 4 external BindingDB | 313 → 313 | 313 → 311 | 310 → 309 | 147 → 146 | 163 → 163 | 0 | 1 |

All three datasets had zero Inactive → Active changes. The pooled run excluded 342 conflicting groups and 490 inconclusive-only groups. Two further previously labelled groups account for the difference between 832 and 834.

## 4. Commands run

- Read `QSARify-Handoff.md`, the newest B1 run brief under `revision_app/runs/`, both worker reports, the scoped Git diff and status, the untracked implementation and evidence, and the cited manuscript sections. `git diff --check` passed for the B1 paths.
- `python -B -m pytest backend/tests -q -p no:cacheprovider --tb=short` stopped before test collection because pytest could not create a temporary file. The worker’s **236 passed** result remains independently unconfirmed.
- **34 distinct targeted backend tests passed** with filesystem capture and the disk-writing project fixture disabled. These covered qualifiers, exclusions, aggregation, CSV provenance, benchmark behavior, collection, and legacy training inputs. The harness isolated Flask startup and used the actual merge function for collection. One initial harness run omitted a symbol the collection test patches. The corrected rerun passed.
- `pnpm lint --no-cache` passed on the worker’s existing environment-file-free frontend snapshot. `pnpm build` stopped with `EPERM` opening `.next/trace`. A snapshot type check encountered missing generated Next.js types. `pnpm exec tsc --noEmit --incremental false` passed from the project’s `frontend/`.
- Read-only Python checks verified all four input and reconstructed-file SHA-256 values and the one-to-one provenance join for all 42,374 pooled rows. I recalculated Table 3 means and sample standard deviations from the individual seeds and checked **48/48** before-and-after metric entries. I checked **90/90** Table 4 entries, including intervals and one-class omissions, and independently recalculated balanced accuracy, specificity and MCC from the two-class confusion matrices. I did not refit the models or regenerate bootstrap samples.

## 5. Checks

VERDICT: FAIL

The scientific tables pass verification. The direct application paths still reproduce the defect B1 was commissioned to remove. The following changes are required before claiming consistent behavior across routes.

1. **Direct collection.** In `backend/app.py`, replace the numeric-only assignment in `process_and_merge_data` with the shared annotation rule and preserve the alternate `relation` field. Keep raw assay rows available to background collection. Apply shared group curation when constructing the public compound result.
2. **ModelBench.** In `backend/app.py`, change both `upload_files` and `process_data`. Accept measured files with SMILES and activity evidence. Recompute their classes and exclusions before feature generation. Preserve explicitly class-only uploads. Changing `process_data` alone leaves the upload rejection in place.
3. **Saved cutoffs.** The workspace curate route currently sends only `records`, and the Flask handler calls `curate_dataset` without the saved cutoff. Forward `collection_config.threshold_nm` for legacy rows. In `backend/experiments/run_benchmark.py` and its callers, distinguish an explicit cutoff override from an omitted option. Honor the saved cutoff on reimport and record the effective value in the manifest.
4. **Class-only records.** In `backend/services/activity_curation.py`, `backend/services/dataset_curation.py`, and the benchmark input adapter, distinguish measurement evidence from an identifier alone. Handle mixed records consistently across curation, preparation and training. A supplied class must never rescue an explicitly missing or invalid measurement. Add regressions for both cases.
5. **Endpoint identity.** In `backend/services/workspace_training_jobs.py` and `backend/services/activity_curation.py`, prevent a training response from combining different endpoint types. Carry `standard_type` into each source measurement and reject incompatible selections before aggregation. Add the 25 nM Ki and 100 nM IC50 regression fixture.

**Staging checks for the orchestrator**

1. In a disposable Study, stub the upstream response with six nM rows for one synthetic target: `CCO > 10000`, `CCN <= 10000`, `CCC = 100`, `CCC > 10000`, `COC = null`, and `CCCl = 0`. Set the cutoff to 10,000 nM.
2. Exercise the direct Flask stream, browser Data Collection export, and background workspace collection. Expect six raw observations in the background dataset. After curation, expect exactly CCO Inactive and CCN Active, both with null pIC50. Verify one conflict, one missing value and one non-positive value. Inspect the saved source qualifiers and policy IDs.
3. Upload the same CSV to ModelBench twice, first without a class column and then with deliberately incorrect classes. Verify that both yield the same two feature-generation records. Upload a separate class-only control and verify its labels survive.
4. Save `CCO > 500` and `CCN = 750` with the cutoff stored only in dataset configuration. Verify that workspace curation, preparation and default offline reimport retain both as Inactive. Check that a mixed Ki/IC50 selection cannot produce a combined response. Remove the synthetic Study and its artifacts.

## 6. Open issues

- `pooled_with_relations.csv` restores qualifiers but retains legacy `bioactivity_class` and `pIC50` columns. I counted **1,130** strict `> 10000 nM` rows still marked Active with populated pIC50, and **55** unusable rows marked Inactive. The corrected benchmark recomputes these fields. The current ModelBench upload path trusts them. Identify these columns as legacy in the evidence handoff and distinguish the reconstructed raw input from a training-ready export.
- The old and corrected per-seed configurations and model parameters matched. The manifests report zero scaffold overlap for seeds 13, 42 and 77 and for all five target-specific internal splits. A full backend-suite rerun, a writable production build, and staging verification remain outstanding.
- Figure 4 still needs regeneration. The verified corrected outputs cover Tables 3 and 4. The sensitivity, permutation, cross-target, bundled-predictor and docking-linked results need to retain their original analysis provenance.

## 7. Manuscript impact

| Section and current sentence or item | Proposed replacement |
|---|---|
| `00_front_abstract.md`, Results, and `04_discussion_conclusion.md`, Conclusions. The pooled and external balanced-accuracy sentences report `0.695 ± 0.014` and `0.528 to 0.629`. | “Across three scaffold-disjoint splits, pooled random forest balanced accuracy was 0.718 ± 0.004 (mean ± sample SD), compared with 0.500 for the majority-class baseline. In retrospective BindingDB testing, balanced accuracy ranged from 0.517 to 0.562 across the four targets with both classes represented.” |
| `02_implementation_methods.md`, Bioactivity Collection and Chemical Curation. “The median measurement is calculated before labelling activities of at most 10,000 nM as Active.” | “For the reported ChEMBL benchmarks, we grouped measurements by target and curated canonical SMILES. At 10,000 nM, `=` and `~` supplied point values, `>` and `>=` bounds at or above the cutoff supported Inactive, and `<` and `<=` bounds at or below it supported Active. We excluded groups with conflicting or exclusively inconclusive evidence. Only point measurements entered the median. Groups supported solely by decisive bounds received a class without a point estimate.” Keep this claim scoped to the benchmarks until the application checks pass. |
| `03_results.md`, ModelBench benchmark. The retention and model-results sentences report 31,193 groups and random forest MCC 0.502 ± 0.028. | “Of 42,374 input rows, 42,197 passed the activity and structure filters. Qualifier-aware aggregation retained 30,359 target–compound groups, comprising 22,903 Active and 7,456 Inactive groups. Random forest achieved balanced accuracy of 0.718 ± 0.004 and MCC of 0.532 ± 0.010.” Replace Table 3 with the verified cells and regenerate Figure 4 from the corrected seed summary. |
| `03_results.md`, Independent external evaluation. “Table 4 reports performance of the fixed target-specific models.” | “Table 4 reports retrospective BindingDB performance for the refitted target-specific models. Agreement-based aggregation retained 309 external target–compound groups, including 146 Active groups. VISFATIN contributed six Active groups and no Inactive groups.” Use the verified Table 4 values and intervals. |
| `03_results.md`, Cross-target stress test. “A leave-one-target-out stress test used the same deduplicated ChEMBL data.” Supplementary Table S2 has the corresponding caption. | “The archived leave-one-target-out stress test used the original numeric-median labels.” Apply the same qualification to the supplementary caption and identify the original label policy beside the archived sensitivity results. |
| `supp_S2_reproducibility_map.md`, main QSAR inputs. “The pooled input has SHA-256 `8a06f0d7b0eb66417eeffb1def27da0404698f7d8a64f92f1dc88baa85bc6529`.” | “We joined the original pooled input to the ChEMBL provenance archive by target and activity ID. The reconstructed input has SHA-256 `077c04118f4a0c0d2ac63b21c3007eab06bc32a120eabc124522ac8ad97587ae`. It retains the original class and pIC50 columns for reconciliation. The corrected benchmark recalculates its endpoint from the measured values and qualifiers.” |