Follow-up to B1_activity_qualifiers_and_aggregation_fix (report: revision/reports/B1_activity_qualifiers_and_aggregation_fix_REPORT.md). An independent cross-check found the issues below. Fix every item exactly, rerun the affected scripts and checks, and update RESULTS.md / PROPOSED_TEXT.md accordingly. Small task: do not start new analyses.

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
## Scope note from the orchestrator

`frontend/app/api/target-intelligence/` is now in your allowed paths for item 1 only. Do not touch `frontend/app/DataCollection/` or `frontend/lib/`: another worker holds them.

Item 4 is the one that matters most. A 25 nM Active measurement and an explicit Inactive label for the same target and the same canonical structure currently both survive into training as opposing examples. That is a contradiction in the training data, not a reporting detail. Reconcile measured and class-only records by target and canonical structure before features are generated, apply the agreement policy once, count the conflict, and leave unrelated class-only controls alone.

The scientific tables are confirmed and stay as they are: the cross-check independently derived all three datasets' counts, matched all three source hashes, and checked 48 of 48 Table 3 entries and 90 of 90 Table 4 entries. Re-run an evaluation only if one of your fixes changes a retained row or a label, and if it does, report the new numbers in the same before-and-after form and say which fix caused it.
