<!-- saved from finalMessage by dispatcher -->

## Summary

Anonymous Data Collection and built-in AD Predict passed the local checks. Anonymous ModelBench still rejects a valid setting entered through its own UI.  
All seven quota defaults match the brief. The anonymous feature-size guard applies to each feature block separately, allowing the combined matrix to exceed the stated ceiling.  
Lint, TypeScript, and 31 focused Flask tests passed. I could match the worker’s count of 207 test cases, but could not reproduce the full-suite pass or production build in the read-only workspace.

## Files changed

None during verification. The instruction “Do not edit any file” precluded saving `revision_app/reports/A1_anonymous_access__verify_REPORT.md`. This response is the report.

I reviewed the newest [worker brief](<D:/AI Agents/VS Code/Qsarify.com/revision_app/runs/A1_anonymous_access/2026-12-01_013117_w04/brief.md>) and [worker report](<D:/AI Agents/VS Code/Qsarify.com/revision_app/reports/A1_anonymous_access_REPORT.md>) under `revision_app/`. The named `revision/` paths were absent. Git showed 23 modified tracked application files and two new application files. All 25 match the worker’s list and allowed paths. Other untracked files were under `revision_app/`. Git status alone cannot establish their authorship.

## Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| Data Collection | The recorded anonymous request surfaced Flask’s 401 as a Next.js 500. | Anonymous Flask requests returned SSE with fixture data. The Next.js route preserves upstream errors, and the page displays them in its analysis log. Defaults are 30/hour and 200/day. | Focused Flask tests, route and page diff. Real ChEMBL streaming through hosted ingress remains pending. |
| Built-in AD Predict | Anonymous prediction returned 401 with no visible error. Signed-in Flask prediction had a 30/minute limit. | The loaded bundled model returned actual predictions for an anonymous single request and a two-row batch. Anonymous limits are 120/minute and 5,000/day for singles, 30/hour for batches. The batch cap remains 500. Signed-in singles changed to 240/minute and batches remain 30/minute. | Flask test client, bundled model, `HEAD` comparison and quota tests. |
| ModelBench training and tuning | Flask required authentication. The training worker accepted numeric text for logarithmic settings. | Anonymous train and tune share 20/hour and 100/day. An edited Logistic Regression `C` reaches Flask as `"1"` and returns **400**. The same request with numeric `1` returns **202**. | Direct Flask route check with session-owned synthetic data and a stubbed executor. |
| ModelBench feature preparation and Reset | Feature preparation required authentication. The Next.js Reset route only acknowledged a client reset. | Feature limits apply to individual blocks. With a four-cell test limit, two allowed blocks produced a **2 × 4** matrix and HTTP 200. Reset still leaves Flask session data in place, and the new middleware exemption also removes its previous generic rate limit. | Synthetic Flask preparation request, Next.js Reset handler and middleware inspection. |
| Target Intelligence handoff and account-only operations | Anonymous users were directed to sign in before the Data Collection handoff. | Eligible targets link to Data Collection with `uniprot_id` prefilled. Study saving still prompts for sign-in. Tested private-literature, workspace and custom-model operations returned 401 anonymously. | Handoff link, receiving page, Study route and focused Flask auth tests. |
| Scientific examples | Eight target examples included three wrong labels. The prediction page contained seven old SMILES. | All eight target entries remain, with three labels corrected. All seven displayed SMILES changed, parse in RDKit, and produce InChIKeys matching their named PubChem records. | Source comparison, RDKit and registry lookups. [NAMPT](https://www.uniprot.org/uniprotkb/P43490/entry), [NTRK1](https://www.uniprot.org/uniprotkb/P04629/external-links), [M2](https://www.ebi.ac.uk/chembl/explore/target/CHEMBL211), [Donepezil](https://pubchem.ncbi.nlm.nih.gov/compound/3152), [Rivastigmine](https://pubchem.ncbi.nlm.nih.gov/compound/77991), [Galantamine](https://pubchem.ncbi.nlm.nih.gov/compound/Galantamine), [Memantine](https://pubchem.ncbi.nlm.nih.gov/compound/memantine), [Celecoxib](https://pubchem.ncbi.nlm.nih.gov/compound/Celecoxib), [Tacrine](https://pubchem.ncbi.nlm.nih.gov/compound/Tacrine), [Rasagiline](https://pubchem.ncbi.nlm.nih.gov/compound/3052776). |
| `/ADPredict` | The live test recorded 404. | The current Next.js configuration returns a permanent redirect rule to `/ADPredictModel`. | Executed `redirects()` locally. The hosted HTTP status and query preservation await staging. |

## Commands run

| Check | Result |
|---|---|
| Scoped `git -C . diff -- …`, `git status --porcelain`, direct reads of both new files, and `git diff --check` | Reviewed the changes. Whitespace check passed. |
| `python -B -m pytest -p no:cacheprovider backend/tests -q --tb=short` | Stopped before collection because pytest could not create a temporary file. Independent source enumeration found **207 cases**, including **34** in the new module. The worker report has no separate “Numbers before → after” table. |
| Focused `pytest` rerun with an in-memory session cache, file logging replaced, and outbound sockets disabled | **31 passed, 3 deselected.** The three deselected cases require writable upload or artifact storage. Passing cases covered quota exhaustion, positive `Retry-After`, separate simulated IPs, signed-in requests, report ownership and account-only routes. |
| Flask test-client probes, RDKit comparisons and registry lookups | Reproduced both ModelBench defects above and obtained real bundled-model predictions. Direct bulk REST requests were inaccessible here. The PubChem comparison independently verified molecular identity, including specified stereochemistry. |
| `pnpm lint --no-cache --cache-location .next/cache/eslint/a1-verify-unused` and `tsc --noEmit --incremental false` | Both passed. Plain lint cache handling initially hit a read-only permission error. `node_modules` existed, so installation was unnecessary. |
| `pnpm build` | Started Next.js 15.5.29 and stalled in the read-only workspace. I interrupted it. The worker’s successful build used process-local workarounds. I did not independently reproduce its built-server or browser smoke tests. |

## Checks

VERDICT: FAIL

1. **Fix the browser-to-Flask training contract.** ModelBench handles `log_slider` through its text-input fallback. Send a numeric value from a control using the catalog’s `min`, `max` and `step`. Keep Flask’s range validation. Add a regression test using the payload produced after a reviewer edits `C`. The existing workflow test leaves that setting untouched. [ModelBench input](<D:/AI Agents/VS Code/Qsarify.com/frontend/app/ModelBench/page.tsx:3166>), [Flask validator](<D:/AI Agents/VS Code/Qsarify.com/backend/app.py:3686>)
2. **Enforce the feature budget across the complete matrix.** Count the combined one-hot, fingerprint and descriptor widths before allocating the blocks. Cover the case where each block fits individually and their sum exceeds the budget. The expected response is 413. [Feature preparation](<D:/AI Agents/VS Code/Qsarify.com/backend/app.py:3315>), [matrix concatenation](<D:/AI Agents/VS Code/Qsarify.com/backend/app.py:3422>)
3. **Test Reset through the browser-facing route.** Forward Reset to Flask with the current session cookie and propagate the result. Restrict the middleware exemption to routes that actually reach a Flask limiter. The worker’s Flask reset tests cannot detect the current Next.js acknowledgement or its missing quota. [Reset handler](<D:/AI Agents/VS Code/Qsarify.com/frontend/app/api/training/reset/route.ts:3>), [middleware exemption](<D:/AI Agents/VS Code/Qsarify.com/frontend/lib/supabase/middleware.ts:12>)

**Staging steps for the orchestrator after fixes**

1. In a clean browser session, open a synthetic eligible P22303 Target Intelligence result. Click **Use in Data Collection**, verify P22303 is prefilled, and run IC50 collection at 10,000 nM. Check progress, results and the Study sign-in prompt.
2. Open `/ADPredict?example=1`. Check for HTTP 308 and `/ADPredictModel?example=1`. Run Donepezil against AChE, then submit `CCO` and `CCN` as a batch. Check each response for a prediction and confidence value.
3. Upload a synthetic CSV headed `smiles,bioactivity_class` with 20 repetitions of `CCO,Active` and `CCN,Inactive`. Prepare Morgan fingerprints, select Logistic Regression, edit `C`, train, inspect metrics, tune, and download the model and report. A second independent browser session should receive 404 for the task. In the first session, click Reset and verify preparation now requires a fresh upload.
4. Temporarily set each short-window anonymous quota to one on staging. Verify the second matching operation returns JSON 429 with a positive `Retry-After`, including train followed by tune. Repeat from a second real client IP and a disposable signed-in account. Restore the original settings.
5. Intercept one request in each core UI with 400, 429, 503 and a network abort. Verify a readable message and cleared loading state. Check signed-out Study saving, private upload, custom-model registration and deployment for sign-in prompts and 401 responses. Clean up any synthetic staging records.

## Open issues

- Hosted per-IP isolation remains unverified. The Next.js helper takes the last `X-Forwarded-For` entry. The checked-in nginx configuration does not establish what address Hugging Face supplies there. [Proxy helper](<D:/AI Agents/VS Code/Qsarify.com/frontend/lib/flask-proxy.ts:31>), [nginx configuration](<D:/AI Agents/VS Code/Qsarify.com/deploy/huggingface/web/docker/nginx.conf:13>)
- A shared constants file still exports all seven old SMILES. Search found no consumer of that export in the inspected frontend directories. The displayed examples are corrected, but the stale copy remains available for future reuse. [Shared examples](<D:/AI Agents/VS Code/Qsarify.com/frontend/lib/constants.ts:77>)
- The quota store remains process-local, and the ModelBench executor has no hard per-task wall-clock timeout. Full-suite, clean-build and hosted-browser verification remain outstanding.