Follow-up to B2_csv_export_and_browser_aggregation_fix (report: revision/reports/B2_csv_export_and_browser_aggregation_fix_REPORT.md). An independent cross-check found the issues below. Fix every item exactly, rerun the affected scripts and checks, and update RESULTS.md / PROPOSED_TEXT.md accordingly. Small task: do not start new analyses.

VERDICT: FAIL

The brief requires the displayed exclusion counts to describe the original measurements and group outcomes. Flask now returns that audit with its curated rows. `frontend/app/DataCollection/results/route.ts` sends `payload.data` through curation again and substitutes the new summary, which describes only the retained inputs. Forward the original result frame when it contains curated rows and the recognized B1 policy IDs. Use `curateResult` for legacy raw results. Add a stream regression that verifies the original counts survive and the curated result bypasses the Python runner. Update `RESULTS.md` and the B2 report with the integrated replay. [Results route](<D:/AI Agents/VS Code/Qsarify.com/frontend/app/DataCollection/results/route.ts:51>) · [Flask result](<D:/AI Agents/VS Code/Qsarify.com/backend/app.py:1179>)

After the fix, the orchestrator should verify on staging:

1. Build the Linux web image with B1 and B2 and verify RDKit `2026.03.1` in the Flask environment. Stub ChEMBL in an isolated instance and collect anonymously at `/DataCollection?uniprot_id=TEST1&activity_type=Ki&threshold_nm=50`. Verify the `pKi` chart, two retained groups, and the original nine-measurement audit. Repeat with the five-row exclusion fixture, a malformed frame, and a 429 with `Retry-After`.
2. Search for `C1`, open C0’s measurement details, clear the filter, and reverse the molecule-ID sort. Verify that C0 stays expanded. Reapply the search and download the CSV. Confirm both groups are present, including the `>` row with blank concentration and pKi, then verify both rows in ModelBench preview.
3. In a signed-in synthetic Study, collect at 50 nM, change the form cutoff to 100 nM, and intercept the dataset save POST before persistence. Verify both groups, their measurement arrays, both policy IDs, the original audit, and `collection_config.threshold_nm` of 50. Replay a large fixture through ingress to check request limits and timeout behaviour.


## Scope note from the orchestrator

One defect, and it is a real loss of information. Flask already returns the exclusion audit over the original measurements. The results route then curates `payload.data` a second time and replaces that audit with a summary of the rows that survived the first pass, so the counts the user reads describe the wrong population. The cross-check reproduced it: an `"inf"` value was counted as one invalid measurement by Flask, and the second pass erased the count.

Forward the original result frame when it already carries curated rows and the recognised B1 policy identifiers. Keep `curateResult` for legacy raw results only. Add the stream regression the cross-check asks for, proving both that the original counts survive and that a curated result does not launch the Python runner at all.

Do not touch `backend/`. Do not change the CSV writer, the search or the row keys: those passed.
