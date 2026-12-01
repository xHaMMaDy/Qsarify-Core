## Summary

- Data Collection, built-in AD Predict, and session-based ModelBench now accept anonymous requests.
- Flask enforces configurable per-IP quotas, and Next.js forwards JSON errors and `Retry-After`.
- Study saving, private literature upload, custom model registration, and workspace deployment require sign-in.
- The Target Intelligence handoff prefills Data Collection, the examples were verified and corrected, and `/ADPredict` redirects to `/ADPredictModel`.

## Files changed

- `backend/app.py` — Enabled anonymous compute, added rate limits and ModelBench session isolation, and kept workspace operations behind JWT verification.
- `backend/tests/test_anonymous_compute.py` — Added quota, authentication, session isolation, and real ModelBench workflow tests.
- `backend/tests/test_qsarify_contracts.py` — Updated the built-in prediction auth test to check rejection of invalid credentials.
- `frontend/app/DataCollection/page.tsx` — Corrected target labels, surfaced HTTP and stream errors, and added a sign-in prompt for Study saving.
- `frontend/app/ADPredictModel/page.tsx` — Replaced seven example SMILES and added inline single and batch errors.
- `frontend/app/ModelBench/page.tsx` — Surfaced API errors and associated session reports with completed task IDs.
- `frontend/app/TargetIntelligence/page.tsx` — Linked eligible anonymous results directly to prefilled Data Collection.
- `frontend/app/api/chembl-data-stream/route.ts` — Preserved SSE on success and returned upstream HTTP errors as JSON.
- `frontend/app/api/predict/route.ts` — Preserved upstream status and quota headers for single and batch requests.
- `frontend/app/api/training/models-and-params/route.ts` — Preserved model catalog status and errors.
- `frontend/app/api/training/process-data/route.ts` — Preserved feature preparation status and session cookies.
- `frontend/app/api/training/task-status/[taskId]/route.ts` — Preserved task status and errors, with no caching.
- `frontend/app/api/training/train/route.ts` — Preserved training errors and `Retry-After`.
- `frontend/app/api/training/tune-hyperparameters/route.ts` — Preserved tuning errors and `Retry-After` and returned 400 for invalid JSON.
- `frontend/app/api/training/update-session-data/route.ts` — Preserved session-update responses and cookies.
- `frontend/app/api/training/upload/route.ts` — Preserved multipart upload status, errors, and session cookies.
- `frontend/app/api/download-model/[model]/route.ts` — Preserved model download errors and quota headers.
- `frontend/app/api/download-tuned-model/[model]/route.ts` — Preserved tuned model download errors and quota headers.
- `frontend/app/api/download-report/[model]/route.ts` — Preserved evaluation report download errors and quota headers.
- `frontend/app/api/download-tuning-report/[model]/route.ts` — Preserved tuning report download errors and quota headers.
- `frontend/components/target-intelligence/StudyHub.tsx` — Displayed a sign-in link for Study saving and workspace deployment.
- `frontend/lib/compute-errors.ts` — Added shared, readable HTTP and network error messages.
- `frontend/lib/flask-proxy.ts` — Forwarded the client IP internally and preserved Flask JSON responses, session cookies, and quota headers.
- `frontend/lib/supabase/middleware.ts` — Applied Flask’s compute-specific quotas in place of Next.js’s generic API limit on those routes.
- `frontend/next.config.mjs` — Added the permanent prediction route redirect.
- `revision_app/reports/A1_anonymous_access_REPORT.md` — Recorded the implementation and verification.

## Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
| --- | --- | --- | --- |
| `GET /api/chembl-data-stream` | Flask rejected anonymous requests with 401. Next.js returned 500 and the page showed a connection error. | Streams anonymously. Validation errors and quota responses retain their status and appear in the analysis log. | Flask quota tests and local Next.js → Flask SSE, 400, and 429 checks. |
| `POST /api/predict` | Flask required JWT authentication. The live AD Predict check reported a silent failure. | Single and batch predictions work anonymously. Each tab renders inline errors. The existing batch row cap applies. | Flask tests and local Next.js → Flask predictions using the bundled model. |
| ModelBench upload, prepare, train, evaluate, and tune | Flask required a JWT. Several proxies converted upstream errors to 503. | Uses a browser session cookie for data, tasks, and downloads. Train and tune share the anonymous run quota. ModelBench displays request and polling errors. | Flask tests exercised real training, tuning, evaluation, and downloads. A local Next.js → Flask smoke test covered upload, preparation, training, reporting, and shared quota enforcement. |
| Study, workspace, literature, and custom models | Account-only. | Study saving and workspace deployment show a sign-in link. Private literature upload and custom model registration retain their sign-in prompts and auth checks. | Flask auth tests and local Next.js 401 checks for Study creation and custom model registration. |
| Target Intelligence handoff | Anonymous users reached a sign-in page. | Eligible targets open Data Collection with the UniProt accession populated. Adding to the Study List requires sign-in. | Handoff link and query parsing in source. Live interaction pending staging. |
| Data Collection examples | Three accessions carried the wrong names and the list was described as common Alzheimer’s targets. | Corrected NAMPT, NTRK1, and CHRM2 and described the list as human targets from several research areas. | Queried all eight UniProt REST records and cross-checked ChEMBL. [NAMPT](https://rest.uniprot.org/uniprotkb/P43490.json), [NTRK1](https://rest.uniprot.org/uniprotkb/P04629.json), [CHRM2](https://rest.uniprot.org/uniprotkb/P08172.json), [ChEMBL target records](https://www.ebi.ac.uk/chembl/api/data/target.json?target_components__accession__in=P43490,P00533,P04629,P08172,P27338,P35354,P22303,P56817) |
| AD Predict examples | The Donepezil example was incorrect and the whole set needed verification. | Uses the PubChem SMILES for all seven examples, preserving stereochemistry where specified. | Exact SMILES and RDKit connectivity comparisons passed for all seven. [PubChem property records](https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/3152,77991,9651,4054,2662,1935,3052776/property/ConnectivitySMILES,SMILES/JSON) |
| `/ADPredict` | 404. | 308 redirect to `/ADPredictModel`, including the query string. | Local Next.js HTTP check. |

## Commands run

- `python -m pytest -p no:cacheprovider backend/tests -q --tb=short` — **207 passed** with `PYTHONPATH` set to `backend`, dotenv loading disabled, and `JOBLIB_MULTIPROCESSING=0`. The first run encountered import-path errors. After fixing the path, Windows blocked Joblib multiprocessing.
- `pnpm build` from `frontend/` — Passed with local Node preloads that skipped dotenv files, switched Next.js build workers to threads, serialized the page export arguments, and used directory junctions for standalone packaging. Standard worker spawning and standalone symlink creation hit Windows permission errors. The preloads were local to the command.
- `pnpm lint` from `frontend/` — Passed with no ESLint errors or warnings. `node_modules` was present, so the dependency install was skipped.
- Python REST and RDKit checks — Verified eight UniProt and ChEMBL mappings and all seven PubChem examples.
- Local HTTP smoke test against the built Next.js routes and Flask — Passed. The ChEMBL stream used a fixture. Prediction and ModelBench training used the actual local implementations.
- Playwright Chrome launch — Blocked by `spawn EPERM`. The sandbox also rejected the alternate PowerShell Chrome launch, so browser interaction checks remain pending.
- `git diff --check` — Passed.

## Checks

- Verified account and anonymous quotas separately, JSON 429 with `Retry-After`, distinct simulated client IPs, the prediction batch cap, and isolation of ModelBench task IDs and reports. The quota key hashes the client IP and UTC date with HMAC-SHA-256. Signed-in single prediction uses 240/minute so its ceiling exceeds the anonymous allowance.
- Anonymous defaults are `QSARIFY_ANON_COLLECTION_PER_HOUR=30`, `QSARIFY_ANON_COLLECTION_PER_DAY=200`, `QSARIFY_ANON_PREDICT_PER_MINUTE=120`, `QSARIFY_ANON_PREDICT_PER_DAY=5000`, `QSARIFY_ANON_PREDICT_BATCH_PER_HOUR=30`, `QSARIFY_ANON_MODELBENCH_RUNS_PER_HOUR=20`, and `QSARIFY_ANON_MODELBENCH_RUNS_PER_DAY=100`.
- The existing upload byte, file, row, and column guards still apply. Anonymous ModelBench also bounds feature expansion and validates training hyperparameters against supported controls.

**Staging steps for the orchestrator**

1. In a private browser window, open a synthetic Target Intelligence report with an eligible P22303 target. Click **Use in Data Collection**, verify the UniProt field, and run IC50 collection at 10,000 nM. Check progress, results, and the Study sign-in prompts.
2. Open `/ADPredict?example=1` and check the redirect. Run the Donepezil example against AChE, then run a two-row batch with `CCO` and `CCN`. Confirm that both modes render predictions.
3. Upload a CSV with columns `smiles,bioactivity_class` and 20 repetitions of the two rows `CCO,Active` and `CCN,Inactive`. Prepare Morgan fingerprints with radius 2 and 8 bits, train Logistic Regression, review the metrics, tune the model, and download its model and report. Open the task URL in a second private session and confirm 404.
4. Temporarily set the collection hourly, prediction minute, batch hourly, and ModelBench hourly quotas to 1 on staging. For each operation, submit two valid requests from one IP and verify a JSON 429 and positive `Retry-After` on the second. Verify train and tune share the quota. Repeat from a different real client IP and with a disposable signed-in account. Confirm that adding client-supplied forwarding headers fails to create a new quota. Restore the defaults.
5. Intercept the collection, prediction, and ModelBench API calls in the browser and return 400, 429 with `Retry-After`, and 503. Then abort each request. Confirm each page shows a readable error and exits its loading state.
6. While signed out, verify the Study and deployment prompts and 401 responses for Study creation, dataset saving, custom model registration, and workspace model deployment. Verify the private literature prompt and rejection of a synthetic `upload_ids` request. Clean up any synthetic staging records created with the disposable account.

## Open issues

- The real Hugging Face ingress needs a two-IP check. Local tests exercised simulated forwarding headers. If the ingress supplies a shared proxy address, visitors will share a quota.
- Rate counters use Flask-Limiter’s in-memory store and reset when the Flask process restarts. The existing ModelBench executor has no hard per-task wall-clock timeout.
- Staging validation is pending. This work was performed locally.
- The synthetic loopback fixture directory `%TEMP%/qsarify-a1-loopback-h7olt_35` remains. A Windows log handle prevented cleanup on exit, and the sandbox blocked recursive cleanup.
