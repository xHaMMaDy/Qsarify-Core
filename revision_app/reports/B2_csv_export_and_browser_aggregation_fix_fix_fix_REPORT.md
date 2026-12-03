## Summary

The regression notes now identify the two point values used for the median.
The proposed manuscript wording now names the grouped audit counters.
All 35 local regression tests passed. One wording change remains in a read-only report.

## Files changed

- `frontend/app/DataCollection/RESULTS.md` identifies the measurements used for the median and pKi.
- `frontend/app/DataCollection/PROPOSED_TEXT.md` describes the exclusion counters shown in the interface.
- `revision_app/reports/B2_csv_export_and_browser_aggregation_fix_fix_fix_REPORT.md` records this review and its checks.

## Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| Data Collection fixture notes | Implied all three measurements contributed to the median | Three measurements were retained. The 10 and 30 nM point values gave a 20 nM median and pKi of 7.69897. | Exact replacement checked on disk, four CSV tests passed |
| Data Collection audit description | Implied a separate count for each exclusion reason | Names the grouped measurement counters and separate group counts | Exact replacement checked on disk |

## Commands run

- From `frontend/`, `../backend/.venv/Scripts/python.exe -B app/DataCollection/test_collection_csv.py -v` passed four tests. `node app/DataCollection/test_collection_stream.mjs` passed three.
- From `backend/`, `.venv/Scripts/python.exe -B -m pytest -p no:cacheprovider tests/test_activity_curation.py tests/test_dataset_curation.py -q` passed 28 tests. The initial invocation from the repository root failed to resolve backend imports.
- Build and lint were not rerun. This follow-up changed Markdown only. The normal Next.js checks can load the restricted `frontend/.env.local`.

## Checks

Both replacement strings were verified on disk. The orchestrator’s staging checks remain pending.

1. Start the isolated Linux web image with B1 and B2, confirm RDKit 2026.03.1 in Flask’s interpreter and stub ChEMBL. Open `/DataCollection?uniprot_id=TEST1&activity_type=Ki&threshold_nm=50` anonymously. Replay the nine-, five- and one-measurement fixtures and compare the pKi chart and audit with `RESULTS.md`. Inject a split malformed frame and expect one terminal error. Return HTTP 429 with `Retry-After` and verify both. Replay a legacy raw result and confirm the packaged adapter returns a curated group.
2. On the nine-measurement result, search for C1, expand C0, clear the search and reverse the molecule-ID sort. Verify C0 stays expanded. Search again, export CSV and open it in ModelBench preview. Verify both rows, including the `>` group with blank concentration and pKi.
3. In a signed-in synthetic Study, collect at 50 nM, change the form to 100 nM and intercept the save POST before persistence. Verify both groups, their measurement arrays, both policy IDs, the nine-measurement audit and `collection_config.threshold_nm` of 50. Replay a larger synthetic fixture through staging ingress to check request limits and timeouts.

## Open issues

The requested audit sentence also occurs in `revision_app/reports/B2_csv_export_and_browser_aggregation_fix_fix_REPORT.md`. The explicit edit allowlist covers only the new report. The orchestrator still needs to apply the same replacement to the prior report.

## Manuscript impact

The median correction clarifies a local fixture result and requires no manuscript change. In **Results, Platform functionality**, replace “The interface reports retrieval progress and summarises record counts, coverage and compound properties.” with “The interface reports retrieval progress, coverage and compound properties. The interface counts source measurements and shows how many had missing or invalid activities, unsupported qualifiers, unusable units or missing or invalid structures. It separately reports retained groups, groups with conflicting labels and groups with only inconclusive bounds.”
