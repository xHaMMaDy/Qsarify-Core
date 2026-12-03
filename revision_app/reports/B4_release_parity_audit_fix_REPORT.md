## Summary

The B4 audit now records 31,193 legacy pooled groups, 30,359 qualifier-aware groups and 1,011 Active-to-Inactive transitions.  
It also distinguishes anonymous compute access in the candidate from the bearer requirement in rc.2.  
The corrected scanner verified 629 frozen paths and reported 31 path/category matches. The standalone instructions now identify the Python interpreter used for collection curation.

## Files changed

- `revision_app/reports/B4_release_parity_audit_REPORT.md` corrects the counts and adds the missing compute-route comparison.
- `release_prep/scan_candidate.py` checks supplied and resolved paths before reading, corrects the template regex and prints the completed count last.
- `release_prep/SECRET_SCAN.md` records the regenerated findings.
- `release_prep/BUILD_CHECK.md` corrects step 5 for standalone startup.
- `release_prep/RESULTS.md` records the B4 follow-up results within the assigned release directory.
- `release_prep/PROPOSED_TEXT.md` gives the corresponding manuscript wording.
- `revision_app/reports/B4_release_parity_audit_fix_REPORT.md` records verification and remaining acceptance checks.

## Behaviour before → after

| Endpoint/UI or artifact | Before | After | Evidence |
|---|---|---|---|
| Pooled-group audit | Reported 30,365 corrected groups and queried a legacy count of 31,199. | Both legacy sources give 31,193. The corrected run retained 30,359 groups, with 1,011 Active-to-Inactive transitions. | B1 `label_reconciliation.json` and `backend/Model/final_tuned_model.metadata.json` |
| Data Collection, AD Predict and ModelBench | The report omitted the rc.2 bearer requirement for these compute routes. | The report identifies the candidate’s designated anonymous routes, configurable limits and browser-side route for curating the stream before export. | Tagged and candidate `backend/app.py` and `frontend/app/DataCollection/results/route.ts` |
| Candidate scanner | Mixed-case private environment names and resolved aliases could bypass exclusions. The initial count could appear on failure. | Both path forms are checked before reading. Only a completed loop emits the screened count. | Five synthetic pre-read checks and both scanner invocations below |
| Template findings | Both environment templates matched. | Only `frontend/.env.example` matched. Synthetic whitespace and comments were rejected and an s-prefixed value matched. | Three regex checks and regenerated finding table |
| Standalone Data Collection | Step 5 omitted interpreter activation. | Step 5 specifies asset placement, the sibling backend, the curation script and verification of the activated Python 3.12 interpreter. | The collection route loads the script from the web directory and defaults to launching `python`. |

## Commands run

- `python -B release_prep/scan_candidate.py` stopped on the changed digest for `backend/app.py` without printing a completed count.
- `python -B release_prep/scan_candidate.py --source-root "$env:TEMP/qsarify-b4-laicb1b3/candidate"` succeeded on the frozen export. Its 31 findings across 629 verified paths included two evidence files with absolute workstation paths. No provider-token, signed-JWT, private-key-header, authenticated-URL, literal-bearer or webhook pattern matched.
- An inline `python -B -` regression check passed five supplied/resolved path cases with reads blocked and three template-regex cases.
- Backend suites, model contracts, frontend install, lint, build and standalone startup were reserved for clean-checkout acceptance. This follow-up changed release tooling and documentation only.

## Checks

1. On a writable clean checkout, run both rc.2 and candidate backend suites from their respective `backend/` directories with `python -m pytest tests -q`. Verify the model bundle against its recorded hash, install it in the candidate and run both model contracts.
2. In the clean candidate frontend, run `pnpm install --frozen-lockfile --ignore-scripts`, `pnpm lint` and `pnpm build`. Follow corrected step 5, verify `python` resolves to the step 2 environment, start `node server.js` and exercise collection. Bootstrap the complete schema in an empty disposable local Supabase stack and verify auth, policies, storage and Realtime.
3. Record the staging web revision, worker revision and model digest. In a fresh anonymous browser, collect AChE (`P22303`) at 10,000 nM. Wait for the curated stream to complete, parse the exported CSV and compare its row count with the completed result. Run the Donepezil AChE example and check class, confidence and domain flag. Upload `backend/tests/fixtures/benchmark_fixture.csv` in ModelBench, train a classifier and verify completion and rendered metrics.
4. Replay the unavailable-ChEMBL fixture with weights 0/0/1. Verify null scores sort last with explanations. In a synthetic study, compare reported and collected target IDs, reopen the saved report and dataset, run a worker-backed prediction, then remove the synthetic records and artifacts.

## Open issues

The completed scan applies to the frozen candidate. The reviewed checkout needs a fresh manifest and scan before release. The two workstation-path findings still require normalized public copies. Clean-install, database and staging acceptance remain with the orchestrator.

## Manuscript impact

- In `03_results.md`, the sentence beginning “Median aggregation by target and compound yielded 31,193 records for modelling” describes the historical fit. Proposed replacement wording is “Historical median aggregation yielded 31,193 target–compound groups (24,560 Active and 6,633 Inactive). Qualifier-aware aggregation retained 30,359 groups, with 1,011 legacy Active groups reclassified as Inactive.”
- In `02_implementation_methods.md`, the sentence beginning “In the deployment described here, Target Intelligence, Data Collection, ModelBench, and AD Predict can be used without an account” describes hosted access. The missing release distinction can follow it as “The auth-configured rc.2 backend required a bearer credential for Data Collection, AD Predict and ModelBench. The candidate permits anonymous access to these compute routes under configurable limits and curates streamed collection results before CSV export.”
- Scanner exclusions, scan findings and local interpreter activation have no corresponding manuscript claim.
