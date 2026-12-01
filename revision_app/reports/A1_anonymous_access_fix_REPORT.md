## Summary

- ModelBench now sends edited log-scale hyperparameters as numbers using the catalog’s range and step.
- Flask checks the combined width of all feature blocks before allocating them.
- Reset now clears the current Flask session through Next.js and forwards Flask’s quota response.
- All 209 backend tests and both local HTTP regressions passed. The browser interaction test hit a Chrome launch restriction.

## Files changed

- `backend/app.py` — Check the combined one-hot, fingerprint, and descriptor budget before building the feature matrix.
- `backend/tests/test_anonymous_compute.py` — Cover the combined budget boundary, edited Logistic Regression `C`, and Flask validation.
- `frontend/app/ModelBench/page.tsx` — Render catalog-defined numeric controls for log-scale parameters and associate each input with its label.
- `frontend/app/ModelBench/anonymous-workflow.test.mjs` — Add a browser training regression and HTTP regressions for Reset and the Next.js middleware quota.
- `frontend/app/api/training/reset/route.ts` — Forward Reset, the session cookie, and Flask’s response through the shared proxy.
- `frontend/lib/supabase/middleware.ts` — Scope the middleware quota exemption to routes backed by Flask’s limiter.
- [A1_anonymous_access_fix_REPORT.md](<D:/AI Agents/VS Code/Qsarify.com/revision_app/reports/A1_anonymous_access_fix_REPORT.md>) — Record the changes, local results, and staging steps.

## Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| ModelBench → `POST /api/training/train` | Editing `C` through the text fallback sent a string that Flask rejected. | The catalog slider stores a number. Flask accepts numeric `0.1` and returns 400 for a string or an out-of-range value. | Backend training workflow test passed. The Playwright test asserts the actual request body and HTTP 202 but could not launch Chrome locally. |
| `POST /api/training/process-data` | Per-block checks allowed a combined matrix to exceed the budget. | A matrix at the budget succeeds. An over-budget sum returns JSON 413 before any feature block is allocated. | Combined-width pytest cases passed for both parameter formats. |
| `POST /api/training/reset` | Next.js acknowledged Reset locally and left Flask’s uploaded-data state active. | Next.js forwards the session cookie. Flask clears the session’s working state, and Next.js forwards the response and quota headers. | A local upload and preparation succeeded, Reset returned Flask’s response and cookie, and preparation then required a fresh upload. The 101st Reset returned JSON 429 with positive `Retry-After`. |
| Next.js-only training routes | The entire training path prefix bypassed the Next.js quota. | Next.js applies its own quota to local-only training routes. | Local `GET /api/training/status` returned 410 for 100 requests, then 429. |

## Commands run

- `python -m pytest -p no:cacheprovider backend/tests -q --tb=short` via a Python wrapper that disabled dotenv loading, with `PYTHONPATH=backend` and `JOBLIB_MULTIPROCESSING=0` — 209 passed.
- `pnpm build` — Passed on rerun with a process-local preload to skip dotenv files, run Next.js workers in process, and allow Windows directory junctions for packaging. The first run compiled and then hit `spawn EPERM`.
- `pnpm lint --no-cache` and `pnpm exec tsc --noEmit --incremental false` — Both passed. `node_modules` was present.
- `node --test --test-isolation=none app/ModelBench/anonymous-workflow.test.mjs` — Two HTTP tests passed against local Next.js and Flask. Chrome launch returned `spawn EPERM` for the browser test. Rerunning the HTTP tests with `--test-name-pattern='^Next.js'` against the standalone build and local Flask also passed.
- `git -c core.whitespace=cr-at-eol diff --check` on the changed tracked files — Passed.

## Checks

Local verification covered the edited numeric training payload, aggregate budget rejection, session reset and cookie forwarding through the standalone build, and the Flask and Next.js quotas on the affected routes. Staging checks for the orchestrator follow.

1. In a clean browser session, open a synthetic eligible P22303 Target Intelligence result. Click **Use in Data Collection**, confirm P22303 is prefilled, and run IC50 collection at 10,000 nM. Check progress, results, and the Study sign-in prompt.
2. Open `/ADPredict?example=1` and verify HTTP 308 to `/ADPredictModel?example=1`. Run Donepezil against AChE, then submit `CCO` and `CCN` as a batch. Check each result for a prediction and confidence value.
3. Upload a CSV headed `smiles,bioactivity_class` with 20 repetitions of `CCO,Active` and `CCN,Inactive`. Prepare Morgan fingerprints, select Logistic Regression, and move `C` one step from 0 to 0.1. Check that the training request sends numeric `0.1` and returns 202. Inspect metrics, tune, and download the model and report. Check that a second independent browser session receives 404 for the task. In the first session, click Reset and verify preparation requires a fresh upload.
4. Temporarily set each short-window anonymous quota to one. Verify the second matching operation returns JSON 429 with a positive `Retry-After`, including train followed by tune. Repeat from a second real client IP and a disposable signed-in account to verify their requests use separate limits. Restore the original settings.
5. In each core UI, intercept a request with 400, 429, 503, and a network abort in separate runs. Verify a readable message and cleared loading state. Check signed-out Study saving, private upload, custom-model registration, and deployment for sign-in prompts and 401 responses. Clean up synthetic staging records.

## Open issues

- The Playwright test for editing `C` still needs a run in an environment that can launch Chrome.
- Staging verification remains pending.
