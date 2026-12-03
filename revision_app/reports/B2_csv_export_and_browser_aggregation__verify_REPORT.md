<!-- saved from finalMessage by dispatcher -->

## Summary

B2 fixes the reported CSV corruption and applies the shared qualifier-aware aggregation to Data Collection.  
All 3 frontend tests and 26 isolated backend tests passed. The fixture and pooled counts matched under the locked RDKit version.  
The review found fixes for interpreter selection, compound-table interactions, empty CSV records, exclusion reporting, and malformed streams.  
The read-only sandbox prevented writing `revision_app/reports/B2_csv_export_and_browser_aggregation__verify_REPORT.md`. The verification report is below.

## Files changed

The verification made no file edits. B2’s implementation and report comprise:

- `frontend/app/DataCollection/page.tsx` displays, exports and submits the curated rows and retains the completed run’s settings.
- `frontend/app/DataCollection/collectionCsv.ts` serializes CSV fields and headers.
- `frontend/app/DataCollection/collectionResult.ts` projects curated rows with measurement counts, policy IDs and endpoint-specific transforms.
- `frontend/app/DataCollection/curate_collection.py` calls the shared B1 curation service.
- `frontend/app/DataCollection/results/route.ts` relays collection progress and curates the final result.
- `frontend/app/DataCollection/test_collection_csv.py` tests field fidelity, qualifier-aware aggregation and reimport.
- `revision_app/reports/B2_csv_export_and_browser_aggregation_REPORT.md` records the implementation and checks.

The brief and report were under `revision_app/`. The scoped diff and status showed B2 source changes only under `frontend/app/DataCollection/`. Other changes were present in the shared working tree. The available snapshots do not establish individual authorship for every concurrent change.

## Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| CSV download | JSON escaping doubled a SMILES backslash. One three-field assay row parsed as four fields. | Both stereochemical fixtures preserve their UTF-8 bytes. The assay row parses as three fields. A single-column record with an empty value still disappears. | CSV regression tests and a separate Python `csv.reader` probe |
| Compound table | Selected the minimum numeric value per ChEMBL molecule ID. | Groups by target and curated canonical SMILES. The table explains the rule and exposes measurement counts, qualifiers and contributing values. Search only matches the representative ID. | Baseline Git diff, nine-measurement fixture and table source |
| Study save | Submitted reduced rows with settings read from the editable form. | Submits all retained rows with the completed run’s settings, audit and policy IDs. Table search and sort affect display only. | Save handler and dataset POST handler |
| Transformed column and histogram | Always labelled `pIC50`. | Uses the returned endpoint. The Ki fixture yields `pKi` of 7.698970004336019 for 20 nM. The bound-only group has an empty transform and contributes no histogram point. | Independent calculation and projection test |
| Collection stream | Relayed raw Flask results for browser-side reduction. | Relays progress and curates the final frame. The mocked transport preserved fragmented UTF-8 and an upstream `429`. Non-finite upstream JSON still aborts the stream. | Inline Node stream probe and isolated Flask merge probe |

## Commands run

- `git -C . diff -- <allowed paths>`, `git -C . status --porcelain -- <allowed paths>` and `git diff --check` reviewed the tracked changes and identified the new files for direct reading. The whitespace check passed.
- From `frontend/`, `python -B app/DataCollection/test_collection_csv.py -v` passed **3 tests** with both the default Python and `backend/.venv`. The diagnostic was `SMILES input F/C=C\Cl | legacy F/C=C\\Cl | export F/C=C\Cl`.
- Reran the reported pytest files `test_activity_curation.py`, `test_dataset_curation.py` and `test_chembl_batch.py`. The normal invocation was blocked by pytest’s writable temporary-directory requirement. An in-memory harness ran the same tests against the relevant source functions without loading Flask’s startup configuration. **26 passed**, including under `backend/.venv`.
- `pnpm exec tsc --noEmit --incremental false` and direct, cache-free ESLint passed. The Next lint wrapper loads local environment files. The production build requires environment loading and writable output, so `pnpm lint` and `pnpm build` were not rerun. Dependencies were already installed.
- Inline Python recounted both pooled CSVs and reran structure grouping and labelling. Inline Node probes checked the SSE adapter. The real Node-to-Python probe hit `spawn EPERM` in this sandbox. The existing standalone trace includes `curate_collection.py`.

## Checks

The worker’s numerical claims appear in **Checks** and **Manuscript impact**. The nine-row fixture matched throughout. It retained two groups, with one conflicting group, one inconclusive-only group and two missing or unusable values. The Active group had three measurements and a 20 nM point median. The `> 50 nM` group was Inactive with empty concentration and transform.

Both pooled archives reproduced **2,020 backslash-containing rows** and **170 minimum-versus-median label flips among 31,634 target–ChEMBL ID groups**. With locked RDKit 2026.03.1, the recount matched the report. Of 42,374 inputs, 42,199 → 42,197 passed filtering, 31,193 → 30,359 groups remained, Active counts were 24,560 → 22,903, and Inactive counts were 6,633 → 7,456. The corrected rule excluded 342 conflicting and 490 inconclusive-only groups. Default RDKit 2025.03.2 yielded 31,199 → 30,365 groups, six more at each stage.

VERDICT: PASS WITH FIXES

1. **`frontend/app/DataCollection/results/route.ts`** calls `execFile("python", ...)`, selecting whichever interpreter is on `PATH`. Use `process.env.QSARIFY_COLLECTION_PYTHON ?? "python"` and document setting it to the locked backend interpreter for local runs. The two installed RDKit versions produced different counts on identical input.
2. **`frontend/app/DataCollection/collectionCsv.ts`** quotes only special characters and edge spaces. Add `field === ""` to the quoting condition. In `test_collection_csv.py`, update the expected empty cell to `""` and assert that `[{"note": ""}]` round-trips as one data row. Currently `note\r\n` parses as just the header.
3. **`frontend/app/DataCollection/page.tsx`** searches only `row.molecule_chembl_id` and renders expandable rows with `key={index}`. Match the representative ID or a contributing measurement’s ID, adding `molecule_chembl_id?: string` to `Measurement` in `collectionResult.ts`. Key each row by target and curated SMILES so an expanded row remains attached to its compound after sorting or filtering. The fixture’s `C1` contributes to the `C0` group and is currently unfindable by search.
4. **`frontend/app/DataCollection/page.tsx`** displays only `invalid_activity_rows` under “missing or invalid values”. Add the separate counts for unsupported qualifiers, unusable units and missing or invalid structures from `exclusion_counts` and `invalid_smiles_rows`. Label measurement and group counts explicitly.
5. **`frontend/app/DataCollection/results/route.ts`** calls `JSON.parse(frame.slice(5))` outside its error handler. Catch malformed frames, emit an SSE `type: "error"` message and close the stream. Coordinate an upstream fix in `backend/app.py` through B1 or the orchestrator. The provisional transform guard needs `np.isfinite(standard_value_num)` alongside `pd.notna(...)` and the positive-value check. I reproduced `"inf"` producing `-Infinity` in Flask’s result JSON before B1 could exclude the measurement.

**Staging checks for the orchestrator**

1. Build the Linux web image with B1 and B2 and verify RDKit 2026.03.1 inside it. In an isolated instance, replay the nine-row fixture through the Flask collection handler. Open `/DataCollection?uniprot_id=TEST1&activity_type=Ki&threshold_nm=50` anonymously. Verify progress reaches a result, the chart says `pKi`, and the table contains the two expected groups. Repeat with a malformed frame and a quota response.
2. Search for `C1`, expand its group and sort the table. Download the CSV while the search is active. Confirm it contains both groups, including the `>` row with blank concentration and `pKi`, then upload it to ModelBench and confirm both rows appear in preview.
3. In a signed-in synthetic Study session, collect at 50 nM, edit the form cutoff and intercept the save POST before persistence. Verify both groups, their measurement arrays and policy IDs, and `collection_config.threshold_nm` still equal to 50. Replay a large fixture through ingress to check the curation timeout and request-size limits.

## Open issues

The Linux build, real packaged subprocess, browser interactions, ModelBench preview and authenticated Study save remain unverified end to end. The adapter sends a single curation progress frame before waiting for Python. The web ingress has a 120-second read timeout and an 8 MiB request-body limit. Verification used local source, archives and fixtures.

## Manuscript impact

- **`02_implementation_methods.md`, Table 2 and Collection.** Replace the Data Collection output cell beginning “Streamed progress, activity and molecule identifiers” with “Streamed progress, curated target–compound groups, contributing activity identifiers and qualifiers, median point concentrations, endpoint-specific transforms, and physicochemical and likeness properties.” Replace “The browser shows activity distributions, drug-likeness flags, and molecular weight versus LogP” with “The browser displays the distribution of median point concentrations as −log₁₀ of concentration in mol/L, labelled by endpoint, alongside drug-likeness and molecular weight versus LogP. The compound table shows contributing values and qualifiers.”
- **`02_implementation_methods.md`, Curation.** Replace “The median measurement is calculated before labelling activities of at most 10,000 nM as Active” with “Measurements are grouped by target and curated canonical SMILES. A group is retained when it has a decisive class and all decisive measurements agree. The reported concentration is the median of eligible exact and approximate point measurements and is blank for bound-only groups. The pooled benchmark used a cutoff of 10,000 nM.” Document that lower bounds at the cutoff support Inactive under the operational policy, including `>=`.
- **`02_implementation_methods.md`, Curation.** Extend “The workspace preserves raw records and stores curated versions with exclusion summaries” with “A Study save from Data Collection stores all retained compound rows, their contributing values, qualifiers and available source identifiers, and the completed collection settings and audit. Background collection preserves its source rows.”
- **`03_results.md`, Platform functionality.** Replace “The interface reports retrieval progress and summarises record counts, coverage and compound properties” with “The interface reports retrieval progress, source measurement counts, retained compound groups and exclusions. Users can inspect contributing measurements and export all retained groups as CSV for ModelBench. An offline round trip through a standard CSV reader preserved the tested SMILES bytes and recovered quoted assay descriptions containing commas.”
- **`03_results.md`, ModelBench benchmark and Alzheimer’s disease case study.** Replace the sentences reporting 42,199 filtered rows and 31,193 modelling records with “Using RDKit 2026.03.1, 42,197 of 42,374 input measurements passed the activity, qualifier and structure filters. Excluding 342 groups with conflicting labels and 490 without a decisive label left 30,359 target–compound groups, comprising 22,903 Active and 7,456 Inactive groups.” Coordinate this replacement with B1’s benchmark results and figures.