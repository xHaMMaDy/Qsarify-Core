Follow-up to B2_csv_export_and_browser_aggregation (report: revision/reports/B2_csv_export_and_browser_aggregation_REPORT.md). An independent cross-check found the issues below. Fix every item exactly, rerun the affected scripts and checks, and update RESULTS.md / PROPOSED_TEXT.md accordingly. Small task: do not start new analyses.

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


## Scope note from the orchestrator

Item 5 names two things. The frontend half is yours: catch the malformed SSE frame, emit an error event and close the stream. The Flask-side guard (`np.isfinite` beside the not-null and positive checks) belongs to the backend and is being handled in the B1 follow-up; do not edit `backend/`. Say in your report that you left it to B1, so the orchestrator can confirm it landed.

Item 1 matters beyond tidiness: the cross-check saw two installed RDKit versions give different counts on identical input, so an unpinned interpreter makes a reader's run unreproducible. Document the variable where a reader will look for it.
