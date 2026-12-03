Follow-up to B2_csv_export_and_browser_aggregation_fix_fix (report: revision/reports/B2_csv_export_and_browser_aggregation_fix_fix_REPORT.md). An independent cross-check found the issues below. Fix every item exactly, rerun the affected scripts and checks, and update RESULTS.md / PROPOSED_TEXT.md accordingly. Small task: do not start new analyses.

VERDICT: PASS WITH FIXES

1. In `frontend/app/DataCollection/RESULTS.md`, replace “Its three measurements gave a 20 nM median and pKi of 7.69897.” with “The group retained three measurements. Its two point values, 10 nM and 30 nM, gave a 20 nM median and pKi of 7.69897.”
2. In `frontend/app/DataCollection/PROPOSED_TEXT.md` and `revision_app/reports/B2_csv_export_and_browser_aggregation_fix_fix_REPORT.md`, replace “Its audit counts all source measurements and their exclusions by reason, and separately reports retained groups, groups with conflicting labels and groups with only inconclusive bounds.” with “The interface counts source measurements and shows how many had missing or invalid activities, unsupported qualifiers, unusable units or missing or invalid structures. It separately reports retained groups, groups with conflicting labels and groups with only inconclusive bounds.” The page groups several audit reasons into single counters.

The route regression covers recognized and legacy frames, cancellation after malformed JSON, and 429 passthrough. Source inspection confirmed that the page displays counters from the original summary and includes that summary in the Study save request.

**Staging checks for the orchestrator**

1. Build and start the Linux web image with B1 and B2. Confirm RDKit `2026.03.1` in Flask’s interpreter. Stub ChEMBL in an isolated instance, open `/DataCollection?uniprot_id=TEST1&activity_type=Ki&threshold_nm=50` anonymously and run each fixture above. Check the `pKi` chart and displayed audit counts. Inject a split malformed frame and confirm one terminal error. Return a 429 with `Retry-After` and confirm both survive. Replay a legacy raw result and confirm the packaged Python adapter returns a curated group.
2. On the nine-measurement result, search for `C1`, expand C0, clear the search and reverse the molecule-ID sort. Confirm C0 remains expanded. Reapply the search, download the CSV and upload it to ModelBench preview. Confirm both rows are present, including the `>` group with blank concentration and pKi.
3. In a signed-in synthetic Study, collect at 50 nM, change the form cutoff to 100 nM and intercept the dataset save POST before persistence. Confirm both groups, their measurement arrays, both policy IDs, the original nine-measurement audit and `collection_config.threshold_nm` of 50. Replay a larger synthetic fixture through staging ingress to check request limits and timeouts.


## Scope note from the orchestrator

Both items are wording accuracy in your own notes, not code. Make the two replacements exactly as written and change nothing else. The second one matters because the page groups several exclusion reasons into single counters, so the earlier sentence promised a finer breakdown than the interface shows.
