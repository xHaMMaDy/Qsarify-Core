## Summary

Data Collection now displays, exports and submits the same qualifier-aware compound rows produced by B1.  
The CSV round trip preserves stereochemical SMILES byte for byte, including both tested backslash patterns.  
The table exposes source measurements and the chart uses the collected endpoint name.  
Three frontend regression tests and 26 related backend tests passed. The production build compiled but did not finish locally.

## Files changed

- `frontend/app/DataCollection/page.tsx` uses the curated result for the table, plots, CSV and Study save, and retains the settings from the completed collection.
- `frontend/app/DataCollection/results/route.ts` forwards collection progress and runs the shared Python curation on the final result.
- `frontend/app/DataCollection/curate_collection.py` passes the collected target, records and cutoff to B1 and returns its rows and audit counts.
- `frontend/app/DataCollection/collectionResult.ts` adds the measurement count, policy identifiers and endpoint-specific transformed column.
- `frontend/app/DataCollection/collectionCsv.ts` writes UTF-8-compatible CSV text, quotes headers and fields, and preserves columns that first appear in later rows.
- `frontend/app/DataCollection/test_collection_csv.py` tests CSV field and byte fidelity, qualifier handling, endpoint naming and reimport.
- `revision_app/reports/B2_csv_export_and_browser_aggregation_REPORT.md` records the evidence and outstanding staging checks.

## Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| Download CSV | JSON escaping doubled a SMILES backslash. A quoted comma turned a three-field assay row into four fields. | Both SMILES fixtures retain their UTF-8 bytes. The three-field assay row parses into its original three fields. Empty cells, embedded quotes, line breaks, edge spaces and Unicode round-trip. | `test_chemistry_and_assay_round_trip`, `test_headers_null_zero_false_and_cr` |
| Compound table and Study save | The browser selected the lowest numeric value per ChEMBL molecule ID and submitted those rows. | B1 groups by target and curated canonical SMILES. Agreeing decisive labels determine the class. Only positive point measurements with `=` or `~` enter the median. A decisive bound can supply a class with empty concentration and transform. The table exposes qualifiers and individual values. | `test_collection_policy_to_download`, `page.tsx` save handler |
| Dataset scope and provenance | The save handler read target, endpoint and cutoff from the editable form. | Search and sort affect the table view. Download and Study submission use **all retained rows**, with their full numerical values, measurement counts, source measurement lists and both policy identifiers. The save also carries the completed run’s settings and curation summary. CSV encodes lists as JSON inside correctly quoted CSV cells. | `prepareCollection`, `downloadCSV`, `saveDatasetToWorkspace`, CSV reimport test |
| Activity distribution and transformed column | The chart and transformed field always said `pIC50`. | Both use the returned endpoint. In the Ki fixture, 20 nM produced `pKi` 7.69897. The histogram includes finite point estimates only. | `test_collection_policy_to_download`, `getActivityChartData` |

## Commands run

- From `frontend/`, `python app/DataCollection/test_collection_csv.py -v` passed all three tests. The diagnostic was `SMILES input F/C=C\Cl | legacy F/C=C\\Cl | export F/C=C\Cl`.
- From `backend/`, `python -m pytest -p no:cacheprovider tests/test_activity_curation.py tests/test_dataset_curation.py tests/test_chembl_batch.py -q` passed 26 tests. An initial root-directory invocation could not resolve the `services` package.
- From `frontend/`, `pnpm lint` passed with no warnings or errors. `pnpm exec tsc --noEmit --incremental false` passed.
- From `frontend/`, `pnpm build` compiled and then stopped with Windows `spawn EPERM`. A diagnostic retry with process-local Next worker threads passed lint and type checking and reached static generation, where the existing webpack configuration function could not be cloned. The result route’s generated file trace included `curate_collection.py`.
- `git diff --check -- frontend/app/DataCollection` passed.

## Checks

The offline fixture supplied nine Ki measurements at a 50 nM cutoff. Two point measurements of 10 and 30 nM and one upper bound on the same curated structure yielded one Active group with a 20 nM median and three measurements. A separate `> 50 nM` group was Inactive with blank numeric and transformed values. The audit counted one conflicting group, one inconclusive-only group and two missing or invalid values. Reading the CSV and reapplying B1 reproduced the retained structures, values, classes and measurement lists.

The orchestrator can verify the staging workflow in three steps.

1. Build the web image with B1 and B2 together. In an isolated instance of that image, replay the nine raw fixture measurements from `test_collection_policy_to_download` as the upstream Flask collection result. Open `/DataCollection?uniprot_id=TEST1&activity_type=Ki&threshold_nm=50` anonymously and run collection. Verify streamed progress, two retained groups and the `pKi` chart and table column. This exercises the packaged Node-to-Python call.
2. Open the table, expand the three-measurement group and search for `C0`. Download the CSV. Verify that both groups are present, the median is 20 and the bound-only row retains `>` with empty `standard_value` and `pKi` cells. Upload the file to ModelBench preview and verify two rows with `smiles` and `bioactivity_class`.
3. Repeat with a signed-in synthetic Study target. After collection, change the form cutoff and intercept the save POST before persistence. Verify that `records` contains both groups with the same values as the CSV, and that `collection_config.threshold_nm` is still 50 with endpoint Ki and both B1 policy identifiers.

## Open issues

The Linux web-image build, packaged HTTP stream, browser interaction and authenticated save request remain unverified. The adapter relies on the deployment layout in which Next runs beside the Python backend. The original Flask stream still returns provisional labels to direct API clients, as recorded in the B1 report. The browser uses the curated results route. Local checks exercised the real curation entry point and export with synthetic data. No staging or production requests, account creation, deployment or database writes were performed.

## Manuscript impact

- **Methods, Table 2, Data Collection** lists “Streamed progress, activity and molecule identifiers, standard values and units, canonical SMILES, physicochemical properties, and drug- and lead-likeness flags”. Replace the output cell with “Streamed progress, target–compound groups, activity and molecule identifiers, measurement counts and qualifiers, median point concentrations and endpoint-specific transforms, curated SMILES, physicochemical properties, and drug- and lead-likeness flags.”
- **Methods, “Collection”** currently says “The browser shows activity distributions, drug-likeness flags, and molecular weight versus LogP.” Replace it with “The browser shows the distribution of point concentrations after transformation as −log₁₀ of the concentration in mol/L, labelled by endpoint (for example, pKi or pIC50), alongside drug-likeness flags and molecular weight versus LogP. The compound table shows measurement counts, qualifiers and individual values. CSV export and Study submission include all retained compound rows, irrespective of table search or sorting.”
- **Methods, “Curation”** currently says “Positive finite activity measurements with valid curated structures are grouped by target and canonical SMILES. The median measurement is calculated before labelling activities of at most 10,000 nM as Active.” Replace it with “Measurements are grouped by target and curated canonical SMILES. Exact and approximate point values at or below the cutoff support Active and higher values support Inactive. Upper bounds at or below the cutoff support Active and lower bounds at or above it support Inactive. Groups are retained when at least one measurement supports a class and all decisive measurements agree. The reported concentration is the median of eligible point values and is left empty for groups supported only by bounds. The pooled benchmark used a 10,000 nM cutoff.”
- **Methods, “Curation”** also says “The workspace preserves raw records and stores curated versions with exclusion summaries.” For browser submission, replace that description with “A Study save from Data Collection stores the retained compound rows, the contributing activity values, qualifiers and available source identifiers, and the collection settings and exclusion counts.” Keep the background collection route described separately.
- **Results, “Platform functionality”** currently says “The interface reports retrieval progress and summarises record counts, coverage and compound properties.” Replace it with “The interface reports source measurements, retained compound groups and exclusions. Users can inspect replicate values and bounds for each retained group and download the grouped data for ModelBench. An offline CSV round-trip test preserved stereochemical SMILES byte for byte and recovered quoted assay descriptions containing commas.”
- **Results, “ModelBench benchmark and Alzheimer’s disease case study”** currently says “Of 42,374 ChEMBL input records, 42,199 passed filtering for positive activity and valid curated structures. Median aggregation by target and compound yielded 31,193 records for modelling, comprising 24,560 active and 6,633 inactive records.” B1’s `backend/experiments/b1-activity-qualifiers/label_reconciliation.json` supports the replacement “Of 42,374 input measurements, 42,197 remained after activity and structure filtering. Excluding 342 target–compound groups with conflicting labels and 490 without a decisive label left 30,359 groups for modelling, comprising 22,903 active and 7,456 inactive groups.”
