## 1. Summary

Study curation now forwards the saved cutoff, and the loopback regression produced two Inactive records and two class-zero feature rows at 500 nM.  
ModelBench retains separate protein–compound rows with target encoding enabled or disabled.  
The mixed-input paths exclude contradictory labels before feature generation and preserve unrelated controls. Study training rejects incompatible known endpoints before invoking training.  
The archived scientific reconciliation reproduced all three audits and the pooled digest. Tables 3 and 4 still use the archived evaluations.

## 2. Files changed

- `backend/app.py` sends measured and class-only uploads through shared curation and returns its audit when every group is excluded.
- `backend/services/activity_curation.py` recognizes `protein_id` and applies agreement to both types of evidence in one target–structure grouping.
- `backend/services/dataset_curation.py` applies shared agreement to mixed Study records.
- `backend/services/workspace_preparation.py` reconciles mixed evidence before classification features.
- `backend/services/workspace_training_jobs.py` checks configured endpoints for contributing class-only datasets and reconciles classification inputs across datasets.
- `backend/experiments/run_benchmark.py` reconciles mixed benchmark inputs before feature generation.
- `frontend/app/api/target-intelligence/workspaces/[workspaceId]/datasets/[datasetId]/curate/route.ts` selects and forwards `collection_config`.
- `frontend/app/api/target-intelligence/workspaces/[workspaceId]/datasets/[datasetId]/curate/route.test.cjs` checks the saved cutoff, persisted labels and preparation counts through both routes.
- `backend/tests/run_workspace_curation_proxy.py` runs the proxy regression against a disposable loopback Flask app.
- `backend/tests/test_activity_curation.py` checks mixed conflicts, agreeing duplicates and unrelated controls across Study and benchmark preparation.
- `backend/tests/test_qsarify_contracts.py` tests ModelBench protein identity and mixed uploads through the upload and feature endpoints.
- `backend/tests/test_workspace_training_jobs.py` tests endpoint rejection before training and mixed evidence across datasets.
- `backend/experiments/b1-activity-qualifiers/RESULTS.md` records the current local evidence and pending staging checks.
- `backend/experiments/b1-activity-qualifiers/PROPOSED_TEXT.md` updates the application wording for the manuscript.
- `revision_app/reports/B1_activity_qualifiers_and_aggregation_fix_fix_REPORT.md` records the implementation and verification.

## 3. Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| Study `/curate` → `/prepare` | The proxy omitted the saved 500 nM cutoff. Only one row was retained, labelled Active. | `CCO > 500` and `CCN = 750` are both Inactive. Preparation reports `{"0": 2}`. | `run_workspace_curation_proxy.py` with both Next.js handlers, a stub store and real loopback Flask. |
| ModelBench `/api/training/process-data` | CCO at 100 nM for T1 and 25 nM for T2 collapsed to one row. Changing T2 to 20,000 nM excluded both. | The two cases return labels `[1, 1]` and `[1, 0]` respectively, with two rows in both encoding modes. With encoding on, the two protein columns identify the corresponding rows. | `test_modelbench_groups_canonical_structure_within_protein`, four cases. |
| Study training run | Configured class-only IC50 could enter a measured Ki response. | Measured IC50 and class-only IC50 configured on the dataset both fail before feature generation, with no artifact. | `test_training_rejects_ki_and_ic50_before_features`. |
| Mixed Study, offline benchmark and ModelBench inputs | A 25 nM Active measurement and an explicit Inactive label for the same target and canonical CCO could both reach feature generation. | The contradiction counts as one excluded group with two observations. Agreeing duplicates collapse, and unrelated class-only controls retain their labels. | Mixed-input tests in `test_activity_curation.py`, `test_qsarify_contracts.py` and `test_workspace_training_jobs.py`. |
| Browser Data Collection results | The earlier B1 handoff reported that a second curation pass erased the raw audit. | The current results route forwards Flask’s terminal frame with the audit intact. | Three existing stream tests and four CSV tests passed locally. |

## 4. Commands run

- `python -B -c "import dotenv, pytest; dotenv.load_dotenv=lambda *a, **k: False; raise SystemExit(pytest.main(['backend/tests','-q','-p','no:cacheprovider']))"` passed 250 tests with three model convergence warnings. The run used `PYTHONPATH=backend` and `LOKY_MAX_CPU_COUNT=1`.
- `python -B backend/tests/run_workspace_curation_proxy.py` passed. `node app/DataCollection/test_collection_stream.mjs` and `python -B app/DataCollection/test_collection_csv.py` passed three and four tests respectively from `frontend/`.
- `reconcile_activity_labels.py` ran with the three archived CSV inputs and archived package versions. It matched the source hashes, pooled reconstruction and every audit and transition table. Outputs went to a temporary directory.
- `run_repeated_benchmark.py` passed on the existing synthetic JSON fixture at seed 42. The saved-cutoff run recorded 500 nM and the explicit override recorded 10,000 nM in both manifests and run summaries.
- `pnpm lint --no-cache` passed. `pnpm build` produced the standalone Next.js output in an environment-file-free copy. The copy used hoisted dependencies and worker threads with a local serialization adjustment to work around Windows process and symlink errors.
- Scoped `git diff --check` passed.

## 5. Checks

The archived inputs use measured evidence, so the mixed-input fix has no effect on their retained rows or labels. The reconstructed pooled input has SHA-256 `077c04118f4a0c0d2ac63b21c3007eab06bc32a120eabc124522ac8ad97587ae`.

| Dataset | Observations | Groups before → after | Active before → after | Inactive before → after | Active → Inactive | Previously labelled groups excluded |
|---|---:|---:|---:|---:|---:|---:|
| Pooled ChEMBL | 42,374 | 31,193 → 30,359 | 24,560 → 22,903 | 6,633 → 7,456 | 1,011 | 834 |
| Target-specific ChEMBL | 43,968 | 31,711 → 30,733 | 24,895 → 23,161 | 6,816 → 7,572 | 1,012 | 978 |
| Article-disjoint BindingDB | 313 | 310 → 309 | 147 → 146 | 163 → 163 | 0 | 1 |

Staging checks for the orchestrator

1. Stub one synthetic target with six nM observations at a 10,000 nM cutoff. Use `CCO > 10000`, `CCN <= 10000`, `CCC = 100`, `CCC > 10000`, `COC = null` and `CCCl = 0`. Open `/api/chembl-data-stream` and `/DataCollection/results` with the fixture accession, `activity_type=IC50` and `threshold=10000`, then download the CSV. Start a disposable Study collection with `POST /api/target-intelligence/workspaces/{workspaceId}/collection-jobs` using the fixture target in `workspace_target_ids`, `activity_type=IC50` and `threshold_nm=10000`. Verify six saved raw observations and compare both terminal summaries and the CSV. Expect CCO Inactive and CCN Active, both with null pIC50, one conflicting group, one missing activity and one non-positive activity.
2. Upload the same file to ModelBench with no class column and again with deliberately wrong classes. Expect the same two retained labels. Upload a separate class-only CCO Active and CCN Inactive control. Run the two CCO protein fixtures from section 3 with one-hot encoding on and off. Then upload the T1 CCO 25 nM measurement alongside a separate class-only file with T1 `C(C)O` Inactive, T1 CCN Active and T2 CCO Inactive. Expect the latter two controls and one conflict covering two rows.
3. Save `CCO > 500` and `CCN = 750` through the Study datasets route with the cutoff only in `collection_config.threshold_nm`. POST to the dataset’s `/curate` and `/prepare` routes and verify two Inactive records and `label_counts = {"0": 2}`. Reimport the same workspace JSON offline and verify 500 nM in the manifest.
4. In one Study, prepare separate datasets for the same target with measured Ki and measured IC50. Repeat with IC50 specified only in a contributing class-only dataset’s configuration. For each pair, POST to `/training-runs` with the two dataset IDs, `classification`, `separate_models`, `random_forest` and `confirm_training: true`, then POST to `/training-runs/{runId}/execute`. Verify the run fails with the incompatible-endpoints error and has no artifact IDs. Remove the synthetic Study and any associated artifacts.

## 6. Open issues

- Staging verification and Figure 4 regeneration from the archived corrected seed summary remain pending. This assignment used local fixtures and a stub store.
- ModelBench’s upload help still says `bioactivity_class` is mandatory. The page is outside the assigned edit paths. For flat ModelBench uploads, supply class-only examples in a separate file. Empty fields in a measured file count as missing measurements.

## 7. Manuscript impact

| Section and current wording | Proposed replacement |
|---|---|
| `02_implementation_methods.md`, Curation. “The median measurement is calculated before labelling activities of at most 10,000 nM as Active.” | “We grouped measurements by target and curated canonical SMILES. At 10,000 nM, `=` and `~` supplied point values. Upper bounds at or below the cutoff supported Active, and lower bounds at or above it supported Inactive. We excluded groups with conflicting or exclusively inconclusive evidence. Only point values entered the median.” |
| `02_implementation_methods.md`, Table 2 and Curation. “The workspace preserves raw records and stores curated versions with exclusion summaries.” | After staging, use “Background collection preserves raw observations. Data Collection reports curated target–compound groups with their source qualifiers and exclusion counts. Workspace curation uses the saved collection cutoff when a measurement lacks its own cutoff.” |
| `02_implementation_methods.md`, Data and features. The upload sentence requires `smiles` and `bioactivity_class`. | “ModelBench accepts SMILES with measured activity evidence or explicit Active and Inactive labels. Rows are grouped within protein before feature generation, independent of target encoding. In mixed inputs, measured and explicit labels must agree within each target and curated canonical structure.” |
| `02_implementation_methods.md`, Target Modeling Workspace. After “A pooled dataset retains target identity, with a fixed categorical encoding when selected.” | Add “Workspace training rejects incompatible known endpoints within a single response, including endpoint types recorded in the configuration of a contributing class-only dataset.” |
| `00_front_abstract.md` and `04_discussion_conclusion.md`, the sentences reporting pooled balanced accuracy of 0.695 and external balanced accuracy of 0.528–0.629. | “Across three scaffold-disjoint splits, pooled random-forest balanced accuracy was 0.718 ± 0.004 (mean ± sample SD), compared with 0.500 for the majority-class baseline. Retrospective BindingDB balanced accuracy ranged from 0.517 to 0.562 across the four targets with both classes.” |
| `03_results.md`, the sentences reporting 31,193 pooled records and MCC of 0.502, and “Table 4 reports performance of the fixed target-specific models.” | “Of 42,374 input observations, 42,197 passed activity and structure filtering. Aggregation retained 30,359 target–compound groups, including 22,903 Active and 7,456 Inactive. Random-forest MCC was 0.532 ± 0.010. The refitted target-specific models were evaluated on 309 BindingDB groups, including 146 Active groups. All six VISFATIN groups were Active.” Update Tables 3 and 4 from the verified archives and regenerate Figure 4. |
| `03_results.md`, “A leave-one-target-out stress test used the same deduplicated ChEMBL data,” and `supp_S4_additional_tables.md`, the Table S2 caption. | “The archived leave-one-target-out stress test used the original numeric-median labels.” Identify the same original label policy for the archived sensitivity and permutation analyses. Preserve the original provenance of the bundled predictor and docking-linked comparisons. |
| `supp_S2_reproducibility_map.md`, the main case-study row assigning the pooled input digest beginning `8a06f0d7`. | “The original pooled input was joined to archived ChEMBL provenance by target and activity ID. The reconstructed input has SHA-256 `077c04118f4a0c0d2ac63b21c3007eab06bc32a120eabc124522ac8ad97587ae`. Its class and pIC50 columns retain the legacy values for reconciliation. The corrected benchmark derives its response from measurements and qualifiers.” |
