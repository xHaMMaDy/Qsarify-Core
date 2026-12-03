Follow-up to B1_activity_qualifiers_and_aggregation_fix_fix (report: revision/reports/B1_activity_qualifiers_and_aggregation_fix_fix_REPORT.md). An independent cross-check found the issues below. Fix every item exactly, rerun the affected scripts and checks, and update RESULTS.md / PROPOSED_TEXT.md accordingly. Small task: do not start new analyses.

VERDICT: FAIL.** ModelBench still sends opposing labels for the same protein and canonical compound into feature generation when two uploaded files infer different types for the same `protein_id`.  
Study curation also retained a contradiction that Study training later removed, dropped a valid regression control, and lost source evidence on reimport.  
The saved-cutoff proxy, the two-protein fixtures and the incompatible-endpoint checks passed locally.  
All three scientific reconciliation tables matched. Independent comparison found zero discrepancies across the 48 Table 3 and 90 Table 4 entries.

## 2. Files changed

None. The verification assignment and filesystem were read-only. This response is the report for `revision_app/reports/B1_activity_qualifiers_and_aggregation_fix_fix__verify_REPORT.md`. No report file was created.

## 3. Behaviour before → after

| Endpoint/UI | Before or comparison condition | Current result | Evidence |
|---|---|---|---|
| Study `/curate` → `/prepare` | The previous proxy omitted the saved cutoff. | With 500 nM specified only in `collection_config`, `CCO > 500` and `CCN = 750` were both Inactive. Preparation returned `{"0":2}`. | Both Next.js handlers against loopback Flask and a stub Study store. |
| ModelBench protein grouping | The previous brief recorded one merged row or an excluded pair for CCO on two proteins. | T1 and T2 retained two rows with encoding on and off. Labels were `[1,1]` or `[1,0]` as expected. | Four `test_modelbench_groups_canonical_structure_within_protein` cases. |
| ModelBench mixed-file conflict | With `protein_id=T1`, a 25 nM CCO measurement and an explicit Inactive `C(C)O` produced one conflict. Only the unrelated CCN control remained. | Changing that ID to `123` in both files produced **zero conflicts and three feature rows**, including both opposing CCO labels. | Independent `/api/training/upload` → `/api/training/process-data` requests with identical CSV schemas in both runs. |
| Study mixed classification | One Study target owned all three rows. Only the measured CCO row repeated its UniProt ID. | `/curate` retained CCO twice with opposite labels and `/prepare` counted `{"0":1,"1":2}`. The training loader retained only the unrelated Active CCN. | Flask curation and preparation followed by `_load_training_inputs` on the same records and a fake Study store. |
| Study mixed regression | A `CCN` row with `pIC50=6.0` prepared successfully on its own. Direct regression preparation also accepted it alongside measured CCO. | Passing the pair through `/curate` first dropped CCN as an invalid class. Regression preparation received one row instead of two. | Independent Flask requests and `prepare_workspace_dataset`. |
| Mixed-evidence reimport | At a 500 nM cutoff, raw `CCO = 750` and explicit `OCC Active` produced one conflict. | Aggregating the same inputs at 10,000 nM first erased the explicit label. Reimport at 500 nM retained CCO as Inactive with zero conflicts. | `curate_dataset` followed by `curate_activity_records` with the cutoff override. |
| Study training endpoint validation | The previous implementation omitted the configured endpoint of a contributing class-only dataset. | Measured Ki paired with measured IC50 or configured class-only IC50 failed before training and produced no artifact. | Both `test_training_rejects_ki_and_ic50_before_features` cases. |

## 4. Commands run

- Read `QSARify-Handoff.md`, the newest worker brief and report under `revision_app/`, the manuscript sections and the changed sources. Ran the requested scoped `git -C . diff`, `git status --porcelain` and `git diff --check`. The whitespace check passed.
- Attempted the full `backend/tests` pytest run with dotenv loading and pytest caching disabled. Pytest could not allocate a temporary file. **37 targeted backend tests passed** using in-memory upload storage, sessions and log handlers. The worker’s 250-test full-suite result remains independently unconfirmed.
- The standalone `python -B backend/tests/run_workspace_curation_proxy.py` also required a writable temporary directory. Its unchanged Node route regression passed against real loopback Flask with in-memory runtime storage.
- From `frontend/`, `node app/DataCollection/test_collection_stream.mjs` passed all **3** tests and `python -B app/DataCollection/test_collection_csv.py` passed all **4**.
- Ran the reconciliation functions on the three source CSVs with the archived package versions. Independently recalculated old median labels, qualifier-aware labels, transitions and exclusions. Reran the seed-42 synthetic benchmark with output captured in memory. The manifest and repeated summary both reported **500 nM** by default and **10,000 nM** with the override.
- `next lint --no-cache` stopped when Next attempted to remove an existing cache file. Direct ESLint on `app`, `components`, `lib` and `hooks` passed. `pnpm build` in the worker’s environment-file-free copy stopped at `EPERM` opening `.next/trace`. This review did not establish a fresh standalone build.

## 5. Checks

VERDICT: FAIL

**The scientific results match.** All three input SHA-256 hashes matched. Reconstructing the pooled CSV yielded `077c04118f4a0c0d2ac63b21c3007eab06bc32a120eabc124522ac8ad97587ae`. Its legacy columns contained the reported 1,130 strict `> 10000 nM` observations labelled Active with populated pIC50 and 55 missing or non-positive observations labelled Inactive.

| Dataset | Observations | Groups before → after | Active before → after | Inactive before → after | Active → Inactive | Previously labelled groups excluded |
|---|---:|---:|---:|---:|---:|---:|
| Pooled ChEMBL | 42,374 | 31,193 → 30,359 | 24,560 → 22,903 | 6,633 → 7,456 | 1,011 | 834 |
| Target-specific ChEMBL | 43,968 | 31,711 → 30,733 | 24,895 → 23,161 | 6,816 → 7,572 | 1,012 | 978 |
| Article-disjoint BindingDB | 313 | 310 → 309 | 147 → 146 | 163 → 163 | 0 | 1 |

The full archived audits and transition tables matched. From the confusion matrices, pooled random-forest balanced accuracy changed from **0.695 ± 0.014 to 0.718 ± 0.004** and MCC from **0.502 ± 0.028 to 0.532 ± 0.010**. External balanced accuracy changed from **0.528–0.629 to 0.517–0.562** across the four two-class targets. The three corrected pooled manifests recorded zero scaffold overlap.

**Required fixes**

1. **Preserve protein IDs through both upload reads.** In `backend/app.py`, `read_file` and `process_data` currently allow pandas to infer identifier types independently. Read target identifiers as text at initial CSV/Excel import and when rereading the saved CSV. Normalize the grouping key consistently in `backend/services/activity_curation.py` without stripping meaningful leading zeros. Add the `123` two-file regression from section 3. It must produce one conflict covering two observations and one surviving CCN feature row.
2. **Use the same Study target during curation and training.** The Study curate proxy selects `workspace_target_id` but sends only `records` and `collection_config`. Forward the owning Study target and use it consistently for grouping in `backend/app.py::target_intelligence_dataset_curate` and `backend/services/dataset_curation.py`, preserving row-level source identifiers. The three-row Study fixture must report one conflict and one Active CCN at curation, preparation and training. In `backend/services/workspace_training_jobs.py`, retain the cross-dataset exclusion audit currently discarded by `curated, _` so conflicts introduced by combining datasets are visible.
3. **Preserve valid regression controls.** In `backend/services/dataset_curation.py`, the measured branch currently sends every non-measured row through `class_only_records`, which requires an Active or Inactive label. Preserve structurally valid rows carrying a finite `pIC50` for regression preparation. Test measured CCO alongside `CCN, pIC50=6.0` through `/curate` → `/prepare` with `task_type=regression`. Both must survive.
4. **Preserve both sources of a mixed label.** In `backend/services/activity_curation.py`, `activity_measurements` retains only measured sources, and the class-only representative branch can discard an inconclusive measured source entirely. Preserve explicit class evidence separately from the computed class, retain measured provenance, and restore both on reimport. The 750 nM fixture must give the same one-conflict exclusion at 500 nM from raw and exported inputs. Update `RESULTS.md` and `PROPOSED_TEXT.md` after these checks pass.

**Staging checks for the orchestrator after the fixes**

1. Stub one synthetic IC50 target at 10,000 nM with `CCO > 10000`, `CCN <= 10000`, `CCC = 100`, `CCC > 10000`, `COC = null` and `CCCl = 0`. Compare `/api/chembl-data-stream`, `/DataCollection/results`, the downloaded CSV and a disposable Study collection job. Expect six raw observations, two curated compounds, null pIC50 for both, one conflict, one missing activity and one non-positive activity.
2. Upload the fixture to ModelBench with classes omitted and again with deliberately wrong classes. Expect CCO Inactive and CCN Active in both runs. Run the two-protein fixtures with encoding on and off. Then upload measured `CCO,123,25,=` in one file and class-only `C(C)O,123,Inactive` plus `CCN,T2,Active` in another. Expect one conflict and only CCN in the feature set.
3. Save the two-row 500 nM fixture with the cutoff only in `collection_config.threshold_nm`. POST to its Study `/curate` and `/prepare` routes and verify `{"0":2}`. Repeat with the partially annotated Study target and regression controls from section 3. Compare retained identities and labels with the training inputs. Reimport the mixed 750 nM export offline at 500 nM and verify one conflict.
4. Create and execute separate-model classification runs pairing measured Ki with measured IC50, then with class-only IC50 specified solely in dataset configuration. Verify both runs fail before artifact creation. Remove the synthetic Study and associated artifacts.

## 6. Open issues

The worker’s declared changes fall within its authorized paths. The dispatch `touchedFiles` list also contains Data Collection and queue changes from the shared working tree. Git status cannot establish individual authorship of those changes.

Staging verification, a writable full-suite and build rerun, and Figure 4 regeneration remain open. ModelBench’s upload help at `frontend/app/ModelBench/page.tsx:2210` still says `bioactivity_class` is mandatory. No hosted tests or Supabase writes were performed in this review.

## 7. Manuscript impact

| Section and current wording | Proposed replacement |
|---|---|
| `02_implementation_methods.md`, Curation, “The median measurement is calculated before labelling activities of at most 10,000 nM as Active.” | “We grouped observations by target and curated canonical SMILES. At 10,000 nM, `=` and `~` supplied point values. Upper bounds at or below the cutoff supported Active, and lower bounds at or above it supported Inactive under the specified policy. Groups with conflicting or exclusively inconclusive evidence were excluded. Only point measurements contributed to the median.” |
| `02_implementation_methods.md`, Data and features, the sentence requiring `smiles` and `bioactivity_class`, and Target Modeling Workspace, after “A pooled dataset retains target identity.” | “ModelBench accepts SMILES with measured activity evidence or explicit Active and Inactive labels. Study curation uses the saved cutoff when a row lacks one. Workspace training checks known endpoint types across contributing datasets.” Defer the general claim of consistent mixed-evidence grouping and reimport until the failing cases pass staging. |
| `00_front_abstract.md` and `04_discussion_conclusion.md`, the pooled and external balanced-accuracy sentences | “Across three scaffold-disjoint splits, pooled random-forest balanced accuracy was 0.718 ± 0.004 (mean ± sample SD), compared with 0.500 for the majority-class baseline. Retrospective BindingDB balanced accuracy ranged from 0.517 to 0.562 across the four targets with both classes.” |
| `03_results.md`, the sentences reporting 31,193 pooled records and MCC of 0.502, and the Table 4 introduction | “Of 42,374 pooled observations, 42,197 passed activity and structure filtering. Aggregation retained 30,359 target–compound groups, including 22,903 Active and 7,456 Inactive. Random-forest MCC was 0.532 ± 0.010. The refitted target-specific models were evaluated on 309 BindingDB groups, including 146 Active groups.” Update Tables 3 and 4 and regenerate Figure 4 from the corrected seed results. |
| `03_results.md`, “A leave-one-target-out stress test used the same deduplicated ChEMBL data,” and `supp_S4_additional_tables.md`, Table S2 caption | “The archived leave-one-target-out stress test used the original numeric-median labels.” Identify the original policy alongside the archived sensitivity and permutation results as well. |
| `supp_S2_reproducibility_map.md`, the pooled-input digest sentence | “The original pooled CSV was joined to archived ChEMBL provenance by target and activity ID. The reconstructed qualifier-bearing input has SHA-256 `077c04118f4a0c0d2ac63b21c3007eab06bc32a120eabc124522ac8ad97587ae`. Its original class and pIC50 columns were retained for reconciliation. The corrected benchmark recalculated labels from measurements and qualifiers.” |
## Scope note from the orchestrator

Two items, both real defects, not reporting points.

Item 1 is a type-inference bug with a scientific consequence. A protein identifier like `123` read as an integer from one upload and as a string from another produces two different grouping keys, so opposing labels for the same protein and the same canonical structure both reach feature generation. Read target identifiers as text at every import and reread, and normalise the key without stripping meaningful leading zeros.

Item 2: also restore the cross-dataset exclusion audit that `curated, _` currently throws away. A conflict that only appears when two datasets are combined is invisible today.

Another worker is editing `backend/services/target_intelligence.py`, `backend/tests/test_target_intelligence*.py`, `docs/target-intelligence/` and `frontend/components/` at the same time. Do not touch those. Your allowed paths list the exact files you may edit.

The scientific tables are confirmed for the third time, by three independent reproductions with matching source hashes, so leave them alone unless one of your fixes changes a retained row or a label.
