Follow-up to B4_release_parity_audit (report: revision/reports/B4_release_parity_audit_REPORT.md). An independent cross-check found the issues below. Fix every item exactly, rerun the affected scripts and checks, and update RESULTS.md / PROPOSED_TEXT.md accordingly. Small task: do not start new analyses.

VERDICT: PASS WITH FIXES

1. **`revision_app/reports/B4_release_parity_audit_REPORT.md`**  
   Replace “30,365 corrected pooled groups and 1,011 Active-to-Inactive transitions” with “30,359 corrected pooled groups and 1,011 Active-to-Inactive transitions.” Replace the instruction to reconcile 31,193 with 31,199 with “The B1 reconciliation and historical model metadata both record 31,193 legacy pooled groups. The qualifier-aware run retained 30,359 groups.”
2. **`revision_app/reports/B4_release_parity_audit_REPORT.md`**  
   Add the missing behaviour row after the Target Intelligence rows. Use “Data Collection, AD Predict, and ModelBench | The auth-configured rc.2 backend requires a bearer credential for these compute routes | The candidate permits designated anonymous compute routes with configurable limits, and the browser collection route curates the stream before export | `backend/app.py` and `frontend/app/DataCollection/results/route.ts`.”
3. **`release_prep/scan_candidate.py` and `release_prep/SECRET_SCAN.md`**  
   Replace the case-sensitive `.env` check with a case-insensitive path-component check on both the supplied path and the resolved root-relative target before `read_bytes()`. The current code admits a synthetic `.ENV.LOCAL` path and an alias resolving into an excluded directory. In the environment-template regex, replace `[^#\\s]` with `[^#\s]`. The current expression accepted whitespace-only input and missed a synthetic value starting with `s`. Move “Screened paths” after the successful scan loop or label the initial count “Candidate paths.” Regenerate `SECRET_SCAN.md` from the corrected scan.
4. **`release_prep/BUILD_CHECK.md`**  
   In step 5, replace the sentence beginning “Mirror the hosted recipe” with “Copy `public` and `.next/static` into the standalone output. Place `backend/` beside the standalone web directory and verify `app/DataCollection/curate_collection.py` is present. Activate the Python 3.12 environment from step 2 in the shell that starts `node server.js`, and verify that `python` resolves to that environment.” The collection route launches `python` from `PATH`, while step 2 installs dependencies into `.venv` without activating it.

**Orchestrator acceptance.** On a writable clean checkout, run both backend suites, the two model contracts with the hash-verified bundle, and the frozen frontend install, lint, production build, and standalone startup. Bootstrap the complete schema in a disposable local Supabase stack. On staging, record the web and worker revisions and model digest. In a fresh anonymous browser, collect AChE `P22303` at 10,000 nM, confirm the curated stream completes, and parse the exported CSV. Run the Donepezil AChE example and check class, confidence, and domain flag. Upload `backend/tests/fixtures/benchmark_fixture.csv` in ModelBench and verify training completes and metrics render. Replay the 0/0/1 outage fixture and check null scores sort last with explanations. With a synthetic study, compare the reported and collected target IDs, reopen the saved report and dataset, test the worker-backed prediction, and clean up the synthetic records and artifacts.


## Scope note from the orchestrator

Items 1 and 2 are corrections to your own report; edit `revision_app/reports/B4_release_parity_audit_REPORT.md` in place. The corrected pooled group count is 30,359, confirmed independently by the B1 cross-check. Do not invent a reconciliation for a number that was never 31,199.

Item 3 is a real defect in the release tooling, not a style point: a case-insensitive filesystem means `.ENV.LOCAL` is the same file as `.env.local`, so the scan would have let it through. Fix the check, fix the regex, then regenerate `SECRET_SCAN.md` from the corrected scan and report what the corrected scan found.

Publish nothing. No push, no tag, no deposit.
