<!-- saved from finalMessage by dispatcher -->

## 1. Summary

The corrected scientific results reproduced. All three dataset audits, all label-transition counts and every reported before-and-after metric in Tables 3 and 4 matched the archived evidence.  
The application follow-up fails verification. The workspace loses saved cutoffs, and ModelBench can merge measurements from different proteins into one training row.  
Mixed measured and class-only records expose two further defects involving contradictory labels and incompatible endpoints.  
A parallel frontend change fixed the browser audit loss described in the worker’s report. The current route preserved the six-observation audit byte-for-byte.

## 2. Files changed

None. This verification was read-only. The requested `revision_app/reports/B1_activity_qualifiers_and_aggregation_fix__verify_REPORT.md` could not be created in this session. This response is the report.

## 3. Behaviour before → after

| Endpoint/UI | Before | After in the reviewed tree | Evidence |
|---|---|---|---|
| Direct Flask collection and background job | The public stream labelled numeric bounds as points and could label missing values Inactive. | Six raw observations yielded CCO Inactive and CCN Active, both with null pIC50. The audit counted one conflicting group, one missing value and one non-positive value. The background job retained all six observations. | `test_collection_stream_curates_groups_and_job_keeps_six_raw_rows` passed. |
| Browser Data Collection export | A second curation pass reduced the audit from six inputs to two and erased the exclusions. | The current route passes the curated Flask frame through intact, including an empty result with a nonempty audit. | Three Node stream tests passed. A separate six-observation replay was byte-identical. |
| ModelBench upload and feature generation | Upload required a class column and processing trusted its contents. | The measured fixture produced labels `[0, 1]` with either missing or deliberately wrong supplied classes. A class-only control retained `[1, 0]`. | The upload-to-features regression passed with in-memory CSV storage. |
| ModelBench multi-protein upload | Feature processing retained separate input rows for different `protein_id` values. | CCO at 100 nM for T1 and 25 nM for T2 became one 62.5 nM group. Changing T2 to 20,000 nM excluded both observations as a conflict and returned HTTP 400. | Local POSTs to `/api/training/upload` and `/api/training/process-data`, with `protein_id` one-hot encoding enabled. |
| Workspace curate and prepare | The proxy sent only `records`. | It still sends only `records`. For `CCO > 500` and `CCN = 750`, the browser request yields one Active row. Sending the saved 500 nM cutoff directly to Flask yields two Inactive rows and two class-zero feature records. | Executed Next.js route with a stub store, Flask regression and independent curation fixture. |
| Offline workspace reimport | An omitted cutoff forced 10,000 nM. | The repeated benchmark used 500 nM by default and 10,000 nM on explicit override. Both the per-seed manifest and repeated summary agreed. | Seed-42 repeated runner and both benchmark artifact regression cases. |
| Mixed records and workspace training | Identifier-only labels could be lost, and Ki and IC50 could be averaged. | Identifier-only controls survived and invalid measurements were excluded. Two explicitly measured endpoints were rejected. A class-only dataset with IC50 recorded in its configuration still entered a Ki training response. A measured and a class-only row could also supply opposite labels for the same target and compound. | Activity regressions, `_load_training_inputs` with a fake store, and independent workspace and benchmark fixtures. |

## 4. Commands run

- Read the newest dispatch brief and the implementation report under `revision_app/`. Ran `git -C . diff --` and `git status --porcelain --` on the requested paths, inspected the untracked sources and evidence, and checked repository-wide status. `git diff --check` passed.
- `python -B -m pytest backend/tests -q -p no:cacheprovider --capture=no` stopped before collection because `conftest.py` requires a writable temporary directory. The worker’s **242-test pass remains unconfirmed**. With filesystem-backed sessions and logging replaced in memory, 32 focused pytest cases passed. Four additional regression cases passed when invoked directly, covering ModelBench, legacy training inputs and both benchmark artifact cases.
- `python -B frontend/app/DataCollection/test_collection_csv.py` passed all **four** current tests. `node app/DataCollection/test_collection_stream.mjs` passed all **three** current tests.
- Ran the reconciliation functions against all three source CSVs using the archived RDKit and pandas versions, with outputs held in memory. Independently recomputed group transitions from individual observations and headline metrics from confusion matrices. The seed-42 repeated runner passed with both cutoffs using the worker’s 50% test split. All nine affected experiment entry points passed `--help`.
- `pnpm exec tsc --noEmit --incremental false` and source-tree ESLint passed. `pnpm lint --no-cache` passed in the worker’s existing environment-file-free frontend copy. `pnpm build` in that copy stopped with Windows `EPERM` opening `.next/trace`. A complete production build remains unverified.

## 5. Checks

VERDICT: FAIL

**Scientific verification.** The fix report refers back to the original B1 report for the numerical table. The independently derived counts below match that table.

| Dataset | Input observations | Groups before → after | Active before → after | Inactive before → after | Active → Inactive | Previously labelled groups excluded |
|---|---:|---:|---:|---:|---:|---:|
| Pooled ChEMBL | 42,374 | 31,193 → 30,359 | 24,560 → 22,903 | 6,633 → 7,456 | 1,011 | 834 |
| Target-specific ChEMBL | 43,968 | 31,711 → 30,733 | 24,895 → 23,161 | 6,816 → 7,572 | 1,012 | 978 |
| Article-disjoint BindingDB | 313 | 310 → 309 | 147 → 146 | 163 → 163 | 0 | 1 |

All three source hashes matched. Reconstructing the pooled CSV yielded SHA-256 `077c04118f4a0c0d2ac63b21c3007eab06bc32a120eabc124522ac8ad97587ae`. Its legacy columns contain the reported **1,130** strict `> 10000 nM` rows labelled Active with populated pIC50 and **55** missing or non-positive rows labelled Inactive. The worker’s saved default-environment reconciliation contains six additional Active groups under both policies in both ChEMBL inputs. The fresh archived-version run matched all three archived audits exactly.

All **48** before-and-after Table 3 entries and **90** Table 4 entries matched their source artifacts at the reported precision. From the confusion matrices, pooled random-forest balanced accuracy changed from **0.695 ± 0.014 to 0.718 ± 0.004**, and MCC from **0.502 ± 0.028 to 0.532 ± 0.010**. External balanced accuracy changed from **0.528–0.629 to 0.517–0.562** across the four two-class targets. All three pooled manifests recorded zero scaffold overlap.

**Required fixes**

1. In `frontend/app/api/target-intelligence/workspaces/[workspaceId]/datasets/[datasetId]/curate/route.ts`, include `collection_config` in the dataset query and forward it alongside `records`. The proxy regression must assert the resulting labels and preparation counts through this entry point.
2. In `backend/services/activity_curation.py` and `backend/app.py::process_data`, recognize ModelBench’s `protein_id` as a target identity before grouping. Preserve separate target–compound groups whether one-hot encoding is enabled or disabled. Test both the same-class and opposite-class examples from section 3.
3. In `backend/services/workspace_training_jobs.py::_load_training_inputs`, include a contributing class-only dataset’s known `collection_config.activity_type` when validating endpoints for a training response. The measured Ki plus configured class-only IC50 fixture must fail before feature generation.
4. In the mixed-input paths in `backend/services/dataset_curation.py`, `backend/experiments/run_benchmark.py` and ModelBench, reconcile measured and class-only records by target and canonical structure before generating features. A 25 nM Active measurement and an explicit Inactive label for the same target and CCO currently survive as two opposing training examples. Apply the agreement policy once, count the conflict and preserve unrelated class-only controls.

**Staging checks for the orchestrator**

1. Stub one synthetic target with six nM observations at a 10,000 nM cutoff: `CCO > 10000`, `CCN <= 10000`, `CCC = 100`, `CCC > 10000`, `COC = null`, `CCCl = 0`. Exercise `/api/chembl-data-stream`, `/DataCollection/results`, CSV download and a disposable Study collection job. Expect six raw observations, two curated compounds and the three exclusion counts in section 3. Compare the Flask and browser terminal summaries.
2. Upload that fixture to ModelBench without classes and again with wrong classes. Expect CCO Inactive and CCN Active both times. Upload the class-only control separately. Then upload the two-protein CCO cases and verify two feature rows with the correct protein identities. Submit the same-target contradictory mixed case and verify the conflict is counted.
3. Save the 500 nM fixture with the cutoff **only** in `collection_config.threshold_nm`. Use the Study’s `/curate` and `/prepare` routes. Expect two Inactive records and `label_counts` of `{"0": 2}`. Reimport the same JSON offline and verify 500 nM in the manifest.
4. In one Study, submit separate measured Ki and IC50 datasets for one target, then repeat with IC50 specified only in the class-only dataset’s configuration. Both training requests must reject the incompatible response before producing an artifact. Remove the synthetic Study and its artifacts.

## 6. Open issues

- The worker’s declared edits fall within its permitted backend, experiment, test and report paths. The shared working tree also contains frontend and queue changes. The dispatch `touchedFiles` list includes those concurrent changes, so it cannot independently establish per-worker authorship. The B2 report identifies its Data Collection edits.
- The B1 report and `backend/experiments/b1-activity-qualifiers/RESULTS.md` now understate browser audit preservation. Update the handoff to record the passing local stream test and pending staging check. ModelBench’s upload help still says `bioactivity_class` is mandatory.
- A writable full-suite run, a completed production build, staging verification and Figure 4 regeneration remain outstanding. No live endpoints or Supabase writes were used in this review.

## 7. Manuscript impact

| Manuscript section and current wording | Proposed replacement |
|---|---|
| `02_implementation_methods.md`, Curation. “The median measurement is calculated before labelling activities of at most 10,000 nM as Active.” | “We grouped measurements by target and curated canonical SMILES. At 10,000 nM, `=` and `~` supplied point values. Upper bounds at or below the cutoff supported Active, and lower bounds at or above it supported Inactive under the specified policy. We excluded groups with conflicting or exclusively inconclusive evidence. Only point measurements contributed to the median.” |
| `02_implementation_methods.md`, Table 2 and “The workspace preserves raw records and stores curated versions with exclusion summaries.” | After staging verification: “Background collection preserves raw observations. Data Collection reports curated target–compound groups with their source qualifiers and exclusion counts. Workspace curation uses the saved collection cutoff when a measurement lacks its own cutoff.” |
| `02_implementation_methods.md`, Data and features, the sentence requiring `smiles` and `bioactivity_class`, and Target Modeling Workspace, after “A pooled dataset retains target identity.” | After the fixes pass: “ModelBench accepts SMILES with measured activity evidence or explicit Active and Inactive labels. Measurements are grouped within target before feature generation. Workspace training rejects datasets with incompatible known endpoints in the same response.” |
| `00_front_abstract.md` and `04_discussion_conclusion.md`, the sentences reporting pooled balanced accuracy of 0.695 and external balanced accuracy of 0.528–0.629. | “Across three scaffold-disjoint splits, pooled random-forest balanced accuracy was 0.718 ± 0.004 (mean ± sample SD), compared with 0.500 for the majority-class baseline. Retrospective BindingDB balanced accuracy ranged from 0.517 to 0.562 across the four targets with both classes.” |
| `03_results.md`, the sentences reporting 31,193 pooled records and MCC of 0.502, and “Table 4 reports performance of the fixed target-specific models.” | “Of 42,374 input observations, 42,197 passed activity and structure filtering. Aggregation retained 30,359 target–compound groups, including 22,903 Active and 7,456 Inactive. Random-forest MCC was 0.532 ± 0.010. The refitted target-specific models were evaluated on 309 BindingDB groups, including 146 Active groups. All six VISFATIN groups were Active.” Update Tables 3 and 4 and regenerate Figure 4 from the corrected seed results. |
| `03_results.md`, “A leave-one-target-out stress test used the same deduplicated ChEMBL data,” and `supp_S4_additional_tables.md`, Table S2 caption. | “The archived leave-one-target-out stress test used the original numeric-median labels.” Identify the original label policy alongside the archived sensitivity and permutation analyses. Preserve the original provenance of the bundled predictor and docking-linked results. |
| `supp_S2_reproducibility_map.md`, the sentence assigning the original `8a06f0d7…` digest to the pooled input. | “The original pooled input was joined to archived ChEMBL provenance by target and activity ID. The reconstructed input has SHA-256 `077c04118f4a0c0d2ac63b21c3007eab06bc32a120eabc124522ac8ad97587ae`. Its class and pIC50 columns retain the legacy values for reconciliation. The corrected benchmark derives its response from measurements and qualifiers.” |