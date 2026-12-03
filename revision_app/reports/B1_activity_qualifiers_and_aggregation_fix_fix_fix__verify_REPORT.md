<!-- saved from finalMessage by dispatcher -->

## 1. Summary

The worker fixed the reported `123` upload conflict, preserved `00123` as a distinct ID, and recorded cross-dataset classification conflicts in the training-run summary.  
Study regression training can still restore a compound that curation excluded. CSV reimport can also discard a valid control, and JSON reimport can undercount source observations.  
All three scientific reconciliation tables matched independently, including the class counts, exclusions and label transitions. The remaining defects affect application inputs and the manuscript claims about them.

## 2. Files changed

None. The verification was read-only. This response is the report for `revision_app/reports/B1_activity_qualifiers_and_aggregation_fix_fix_fix__verify_REPORT.md`. The report file was not created.

## 3. Behaviour before → after

| Endpoint/UI | Before or comparison condition | Verified result | Evidence |
|---|---|---|---|
| ModelBench upload → process | The preceding review found three feature rows when two files represented protein `123` differently. | CSV and XLSX now produce one two-observation conflict and one surviving Active CCN. `00123` and `123` stay distinct with encoding on and off. | Flask upload and process tests in `test_qsarify_contracts.py` |
| Study classification | The preceding review found opposite CCO labels when only one row repeated the target’s UniProt ID. | Curation, preparation and the training loader retain only Active CCN. Across two datasets, the run records one conflict covering two observations, including when every group is excluded. | Loopback proxy and `test_workspace_training_jobs.py` |
| Study regression | Measured CCO at 100 nM and standalone CCN at pIC50 6.0 prepare as 7.0 and 6.0. | Adding explicit Inactive `OCC` makes curation exclude CCO. Preparation then reports only 6.0, but training generates features for **6.0 and 7.0** and reports zero conflicts. | `curate_dataset` → `prepare_workspace_dataset` → `_load_training_inputs` → `_features`, using the same records and a fake Study store |
| Curated CSV reimport | At 500 nM, raw records and curated JSON both exclude the conflicting 750 nM CCO pair and retain unrelated Active CCN. | The browser-exported CSV loses CCN as `missing_activity`. The benchmark loader reports that no valid labelled molecules remain. | Actual `collectionCsv` output read with pandas and passed to `prepare_benchmark_frame` |
| Curated JSON provenance | Two agreeing explicit CCO observations plus a later opposing measurement give one conflict covering three source observations. | Curating the agreeing pair alongside an unrelated measurement preserves only the first explicit source. Reimport reports one conflict covering **two** observations. | `curate_dataset` on raw and reimported records with distinct activity IDs |
| ModelBench literal text IDs | `NA` and `NULL` were supplied as two distinct `protein_id` values on opposing CCO measurements. | Both IDs became null in the upload preview. Processing reported a false conflict and retained only the unrelated control. | Independent Flask upload → process requests |

## 4. Commands run

- Read the handoff, the newest dispatched brief and worker report under `revision_app/`, the changed code, untracked evidence and relevant manuscript sections. Ran the requested scoped `git diff` and `git status --porcelain`. Scoped `git diff --check` passed.
- Attempted `pytest backend/tests -q -p no:cacheprovider` with dotenv loading disabled. Pytest could not allocate a temporary file. **49 targeted backend tests passed** with in-memory uploads, sessions and logging. The worker’s full **262-test** result remains independently unconfirmed.
- `python -B backend/tests/run_workspace_curation_proxy.py` stopped at temporary-directory creation. All **3** underlying Node tests passed against loopback Flask with in-memory runtime storage. The Data Collection stream and CSV suites passed **3** and **4** tests respectively.
- `pnpm lint --no-cache` passed in the isolated frontend copy. Direct ESLint passed on the current checkout. `pnpm build` in the isolated copy stopped with `EPERM` opening `.next/trace`. This review did not verify a fresh standalone build.
- Reran the reconciliation functions on all three source CSVs and independently recalculated the group counts and transitions. Reran the seed-42 synthetic benchmark with outputs captured in memory. Both the manifest and repeated summary recorded **500 nM** from the saved configuration and **10,000 nM** with the override.

## 5. Checks

VERDICT: FAIL

**Required fixes**

1. In `backend/services/workspace_training_jobs.py:152`, `class_only_records=prepared if classification else ()` omits opposing explicit evidence during regression. Apply the same group exclusions used by Study curation while retaining standalone finite pIC50 controls. The regression fixture in section 3 must produce only `[6.0]` in both preparation and training, with one two-observation conflict.
2. In `backend/services/activity_curation.py:255`, the `if not measurements` branch exports only a representative row. Preserve all explicit source observations and identify class-only exported rows unambiguously during reimport. Test the actual browser CSV with the unrelated CCN control and the JSON export with two distinct explicit activity IDs. A missing measurement in a genuinely measured row must still count as missing.
3. In `backend/app.py:1512`, `:1514` and `:3322`, the pandas readers apply default missing-value parsing to target IDs despite `dtype=str`. Preserve literal identifier text at initial import and CSV reread while retaining missing-value handling for measurement columns. The `NA`/`NULL` fixture must retain all three rows and report zero conflicts.
4. Narrow the general grouping claim in `backend/experiments/b1-activity-qualifiers/PROPOSED_TEXT.md`. An independent class-only upload containing Active CCO, Inactive `OCC` and Active CCN produced three feature rows and no activity audit. The proposed sentence “Groups with opposing labels are excluded” needs to identify the input paths where that rule applies.

**Scientific reconciliation.** The worker report has no separate “Numbers before → after” table. I reconstructed the figures from the source CSVs using archived RDKit 2026.03.1. All three input hashes matched. The reconstructed pooled CSV matched SHA-256 `077c04118f4a0c0d2ac63b21c3007eab06bc32a120eabc124522ac8ad97587ae`.

| Dataset | Observations | Groups before → after | Active before → after | Inactive before → after | Active → Inactive | Previously labelled groups excluded |
|---|---:|---:|---:|---:|---:|---:|
| Pooled ChEMBL | 42,374 | 31,193 → 30,359 | 24,560 → 22,903 | 6,633 → 7,456 | 1,011 | 834 |
| Target-specific ChEMBL | 43,968 | 31,711 → 30,733 | 24,895 → 23,161 | 6,816 → 7,572 | 1,012 | 978 |
| Article-disjoint BindingDB | 313 | 310 → 309 | 147 → 146 | 163 → 163 | 0 | 1 |

Every archived before-and-after audit and transition table matched. The seed confusion matrices reproduced random-forest balanced accuracy **0.718 ± 0.004** and MCC **0.532 ± 0.010**. All three manifests reported zero scaffold overlap. External balanced accuracy was **0.517–0.562** across the four targets with both classes.

**Staging checks for the orchestrator after fixes**

1. Upload the `123` mixed-file fixture through `/api/training/upload`, then call `/api/training/process-data`. Repeat with CSV and XLSX. Expect one two-observation conflict and only Active CCN. Repeat with distinct `00123`/`123` and `NA`/`NULL` identifiers, with encoding on and off. Verify the literal IDs in the preview and zero cross-protein conflicts.
2. In a disposable Study, save measured `CCO = 100 nM`, explicit Inactive `OCC`, `CCN` at pIC50 6.0 and benzene at pIC50 6.5. POST to the dataset’s `/curate` and `/prepare` routes with regression selected for preparation. Create and execute a confirmed `separate_models` random-forest regression run. Expect one two-observation exclusion and exactly **two** records across the training and test partitions.
3. Repeat the two-dataset classification test with measured CCO and explicit Inactive `OCC` as the only inputs. Poll the run detail. Expect `failed`, one conflict covering two observations in `result_summary.activity_curation`, and no artifact IDs.
4. Export the 750 nM fixture with unrelated Active CCN through the browser CSV serializer. Reimport at 500 nM and verify that only CCN survives. Repeat the JSON provenance case and verify three conflicting source observations. Remove the synthetic Study and its artifacts.

## 6. Open issues

The worker’s declared source changes are within its authorized paths. The shared Git status and dispatch `touchedFiles` list also contain concurrent work, so they cannot establish individual authorship. The worker reported that initial diagnostics initialized default local logging with dotenv enabled. This review did not inspect local logs or environment files.

Hosted Excel support remains unverified. The web Dockerfile installs `backend/requirements-lock.txt`, which lists neither `openpyxl` nor `xlrd`. ModelBench help still says `bioactivity_class` is mandatory. Figure 4 regeneration, a writable full-suite/build rerun and staging verification remain pending. This review made no hosted requests or Supabase writes.

## 7. Manuscript impact

| Manuscript section and affected sentence | Proposed wording |
|---|---|
| `02_implementation_methods.md`, Data and features. “ModelBench previews and validates uploaded CSV or Excel tables with required columns `smiles` and `bioactivity_class`, using Active and Inactive as labels.” | “ModelBench accepts CSV tables containing SMILES and either measured activities or explicit Active and Inactive labels. For mixed-file uploads containing measurements, it checks agreement by target and curated canonical SMILES before feature generation.” Add Excel once verified on staging. |
| `02_implementation_methods.md`, Chemical Curation. “The median measurement is calculated before labelling activities of at most 10,000 nM as Active.” | “At 10,000 nM, point measurements supplied numerical values and directional bounds could support a class. Groups with conflicting or exclusively inconclusive evidence were excluded. Only point measurements entered the median.” |
| `02_implementation_methods.md`, Chemical Curation and Target Modeling Workspace. The sentences about stored exclusion summaries and candidate review omit cross-dataset exclusions. | “Study classification reconciles measured and explicit class evidence across selected datasets by owning target and curated canonical SMILES. The training-run summary records conflicts found when datasets are combined.” Defer broader regression and export claims until the discrepancies above are resolved. |
| `03_results.md`, the 31,193-record case-study sentence and the Table 3 and 4 results. The abstract and conclusion also give the earlier balanced accuracies. | “Of 42,374 pooled observations, 42,197 passed activity and structure filtering. Aggregation retained 30,359 groups, including 22,903 Active and 7,456 Inactive. Random-forest balanced accuracy was 0.718 ± 0.004 and MCC was 0.532 ± 0.010. External balanced accuracy ranged from 0.517 to 0.562 across the four BindingDB targets with both classes.” Update the tables and Figure 4 together. |