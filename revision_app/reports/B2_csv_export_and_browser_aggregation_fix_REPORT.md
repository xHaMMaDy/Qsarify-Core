## Summary

Data Collection now supports a locked Python interpreter, preserves single-field empty CSV rows, and finds compound groups by contributing ChEMBL ID.  
The table keeps each visible group’s identity during sorting and filtering. The summary distinguishes measurement exclusions from group outcomes.  
Malformed JSON now produces one readable error and closes the stream.  
All 33 automated tests, lint and TypeScript passed. The production build compiled before Windows blocked a worker launch.

## Files changed

Paths in the first nine bullets are relative to `frontend/app/DataCollection/`.

- `results/route.ts` selects the configured interpreter and terminates malformed result streams.
- `collectionCsv.ts` quotes empty fields.
- `collectionResult.ts` types contributing identifiers and exclusion counters and matches ChEMBL IDs across a group.
- `page.tsx` uses target and curated SMILES as the row key, displays contributing IDs and separates measurement and group counts.
- `test_collection_csv.py` checks a single empty data cell and the C1-to-C0 search against the existing nine-measurement fixture.
- `test_collection_stream.mjs` tests malformed frames, stream closure, upstream cancellation and quota passthrough.
- `README.md` documents local interpreter selection and the RDKit version check.
- `RESULTS.md` records fixture outcomes and verification limits.
- `PROPOSED_TEXT.md` gives the corresponding manuscript wording.
- `revision_app/reports/B2_csv_export_and_browser_aggregation_fix_REPORT.md` records this follow-up and the staging checks.

## Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| Data Collection results route | Curation always launched `python` from PATH. | `QSARIFY_COLLECTION_PYTHON` selects the executable. An unset variable falls back to `python`. | `results/route.ts`, backend lock, local interpreter reporting RDKit 2026.03.1 |
| CSV download | A single empty cell after the header disappeared on reimport. | `note\r\n""` parses as one header and one data row containing an empty string. | `test_single_empty_cell_round_trip` |
| Compound table | Searching C1 missed its group. Expansion followed the row index when rows moved. | C1 finds representative C0. Expanded details show contributor IDs. Visible rows keep their target-and-curated-SMILES key when reordered. | `test_collection_policy_to_download` and row rendering in `page.tsx` |
| Results summary | Only invalid activity values were shown among measurement exclusions. | The page separately counts missing or invalid activities, unsupported qualifiers, unusable units and missing or invalid structures. Retained, conflicting and inconclusive-only groups are labelled separately. | Five-measurement fixture returned one of each exclusion and one retained group. JSX reads the corresponding counters. |
| Malformed collection event | JSON parsing could throw before the route emitted an error. | A split frame containing `-Infinity` emits one error after progress, closes the reader, cancels the upstream and discards the trailing result. HTTP 429 passes through intact. | Both tests in `test_collection_stream.mjs` |

## Commands run

- From the project root, `backend/.venv/Scripts/python.exe -B frontend/app/DataCollection/test_collection_csv.py -v` passed 4 tests. The nine Ki measurements yielded two groups at 50 nM.
- From `frontend/`, `node app/DataCollection/test_collection_stream.mjs` passed 2 offline route tests.
- From `backend/`, `.venv/Scripts/python.exe -B -m pytest -p no:cacheprovider tests/test_activity_curation.py tests/test_dataset_curation.py -q` passed 27 tests. A separate five-measurement check exercised all four displayed exclusions.
- From `frontend/`, `pnpm lint`, `pnpm exec tsc --noEmit --incremental false` and the scoped `git diff --check` passed.
- `pnpm build` compiled in the project frontend, then stopped at the lint/type-check worker with Windows `spawn EPERM`. An earlier temporary build copy failed webpack resolution across drive letters. A direct Node-to-Python launch also returned `spawn EPERM`.

## Checks

Local CSV reimport preserved both groups and their measurement arrays. The C0 group had three measurements, a 20 nM median and pKi 7.69897. The inactive lower-bound group retained `>` with empty concentration and pKi. Source inspection confirmed that export and Study save use the complete collection and that save reads the completed run’s cutoff.

1. Build the Linux web image with B1 and B2. Verify RDKit 2026.03.1 with the interpreter used by the results route. In an isolated instance, replay the nine-row fixture through Flask. Open `/DataCollection?uniprot_id=TEST1&activity_type=Ki&threshold_nm=50` anonymously and run collection. Verify progress, the two groups and the pKi chart. Replay a malformed frame and a quota response separately. Check for a single terminal error in the first case and the quota message in the second.
2. Search for C1 and expand C0. Clear the search to show both groups, reverse their order and verify C0 stays expanded. Reapply the C1 search and download the CSV. Confirm both groups are present, including the `>` row with empty concentration and pKi. Upload to ModelBench and confirm two preview rows.
3. In a signed-in synthetic Study, collect at 50 nM, change the form cutoff and intercept the dataset save POST before persistence. Verify both groups, their measurement arrays, aggregation and qualifier policy IDs, and `collection_config.threshold_nm` equal to 50. Replay a large synthetic fixture through ingress and record the request-size and curation-timeout behaviour.

## Open issues

The complete Linux build, packaged Node-to-Python call, browser interactions, Study request and ingress limits remain staging checks. The Flask-side finite-value guard was left to B1. The orchestrator should confirm the integrated handler excludes an `"inf"` measurement and emits valid JSON for the remaining measurements.

## Manuscript impact

- **Availability and requirements.** After “The backend uses Python, Flask, RDKit, scikit-learn and imbalanced-learn,” add “For local Data Collection runs, set `QSARIFY_COLLECTION_PYTHON` to the interpreter installed with the backend dependency lock (RDKit 2026.03.1).”
- **Methods, Collection.** After “The browser shows activity distributions, drug-likeness flags, and molecular weight versus LogP,” add “A search for a ChEMBL molecule identifier retrieves the group containing that measurement. Expanding the group shows the contributing identifiers, qualifiers, values and units. The summary counts measurements with missing or invalid activity, unsupported qualifiers, unusable units or missing or invalid structures. It separately counts retained groups, groups with conflicting labels and groups with only inconclusive bounds.”
- **Methods, Collection.** After “It combines those records with physicochemical properties and reports progress through server-sent events,” add “If the collection stream contains malformed JSON, the interface displays an error and ends the run.”
- **CSV empty-field quoting and React row keys.** No manuscript sentence describes either implementation detail. The proposed Collection text covers the visible search and expansion behaviour.
