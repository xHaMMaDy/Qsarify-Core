## Summary

The results route now forwards Flask’s B1-curated collection frame with its original exclusion audit.
All three offline Flask-to-Next.js replays preserved the complete stream byte for byte, including the case where no groups survived.
The stream regression recorded zero Python launches for recognized B1 results and confirmed that legacy raw results still select the Python adapter.

## Files changed

- `frontend/app/DataCollection/results/route.ts` recognizes both B1 policy IDs and checks retained rows for curated structures and measurement arrays before forwarding the frame.
- `frontend/app/DataCollection/test_collection_stream.mjs` checks frame preservation, zero runner calls, empty results and fallback selection.
- `frontend/app/DataCollection/README.md` identifies when the local Python adapter runs.
- `frontend/app/DataCollection/RESULTS.md` records the integrated replay and stream regression.
- `frontend/app/DataCollection/PROPOSED_TEXT.md` specifies the audit population and limits interpreter guidance to legacy raw results.
- `revision_app/reports/B2_csv_export_and_browser_aggregation_fix_fix_REPORT.md` records this fix and its verification.

## Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| Results stream, nine Ki measurements at 50 nM | The second pass reported two inputs and erased the exclusions. | Nine inputs, two retained groups, two invalid or missing activities, one conflicting group and one inconclusive-only group. | Prior cross-check and integrated replay |
| Results stream, five measurements | The summary reported one input and zero exclusions. | Five inputs, one retained group and one exclusion each for missing activity, unsupported qualifier, unusable unit and missing structure. | Prior cross-check and integrated replay |
| Results stream, single `"inf"` measurement | The invalid measurement disappeared from the audit. | One input, one invalid activity and zero retained groups. | Integrated replay with an empty result array |
| Legacy raw result | Called the Python adapter. | Still calls the adapter. Either unrecognized policy ID or a raw row among curated rows also selects the adapter. | Runner call-count regression |

## Commands run

- `node app/DataCollection/test_collection_stream.mjs` passed all three tests, including malformed-stream termination and HTTP 429 passthrough.
- `../backend/.venv/Scripts/python.exe -B app/DataCollection/test_collection_csv.py -v` passed all four tests.
- Backend virtual-environment Python ran `-B -m pytest -p no:cacheprovider backend/tests/test_activity_curation.py backend/tests/test_dataset_curation.py -q`. All 27 tests passed.
- A local Python-to-Node pipeline exercised the Flask generator and merge function with stubbed ChEMBL inputs, then asserted stream equality through the actual Next.js results handler for all three fixtures.
- `pnpm exec tsc --noEmit --incremental false` and `pnpm lint` passed. Lint and build used temporary source copies without local environment files. Initial builds encountered dependency-junction resolution errors. With dependencies installed in the copy using `pnpm install --offline --frozen-lockfile --ignore-scripts`, `pnpm build` compiled successfully, then stopped at the lint/type-check phase with Windows `spawn EPERM`.
- A real legacy route replay reached the curation error event. A direct Node `execFile` probe against the backend interpreter reproduced `spawn EPERM`.

## Checks

The page reads the result summary for its counters and copies it into the Study save request. The local replay verified the stream feeding both consumers. The orchestrator should verify the following on staging.

1. Build the Linux web image with B1 and B2. Check RDKit `2026.03.1` in Flask’s interpreter. Stub ChEMBL in an isolated instance and open `/DataCollection?uniprot_id=TEST1&activity_type=Ki&threshold_nm=50` anonymously. Check the pKi chart and the nine-row and five-row counts above. Replay a malformed frame and verify one terminal error. Return HTTP 429 with `Retry-After` and verify both pass through. Replay a legacy raw result and verify the Python adapter returns the curated group.
2. Search for `C1`, expand C0, clear the search and reverse molecule-ID sorting. Verify C0 stays expanded. Reapply the search and export CSV. Verify both groups in the CSV and ModelBench preview, including the `>` group with blank concentration and pKi.
3. In a signed-in synthetic Study, collect at 50 nM, change the form to 100 nM and intercept the dataset save POST before persistence. Verify both groups, their measurement arrays, both B1 policy IDs, the original audit and `collection_config.threshold_nm` of 50. Replay a large synthetic fixture through ingress and check request limits and timeouts.

## Open issues

The complete Linux build, real legacy subprocess, browser interactions, intercepted Study request and ingress limits still need staging verification.

## Manuscript impact

In **Results, Platform functionality**, replace “The interface reports retrieval progress and summarises record counts, coverage and compound properties.” with “The interface reports retrieval progress, coverage and compound properties. Its audit counts all source measurements and their exclusions by reason, and separately reports retained groups, groups with conflicting labels and groups with only inconclusive bounds.”

In **Availability and requirements**, the sentence “The backend uses Python, Flask, RDKit, scikit-learn and imbalanced-learn.” remains accurate. If the proposed local setup guidance is included, follow it with “For local Data Collection runs against a legacy backend that returns raw measurements, set `QSARIFY_COLLECTION_PYTHON` to the interpreter installed with the backend dependency lock (RDKit 2026.03.1).”
