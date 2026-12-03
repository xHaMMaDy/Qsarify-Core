<!-- saved from finalMessage by dispatcher -->

## Summary

The B4 audit correctly identifies why the cited backend release cannot reproduce the full QSARify workflow.  
I verified the release ZIP, evidence inventory, historical model bundle, and both frozen Target Intelligence evaluations.  
The B4 report gives two incorrect pooled-group counts. Its scanner and standalone startup instructions also need fixes.  
This was a read-only verification. The requested report is delivered here because the task prohibited file edits and the workspace is read-only.

## Files changed

No files changed during verification. I inspected these B4 outputs directly because `.git/info/exclude` hides `release_prep/` from ordinary Git status.

| Path | B4 change reviewed |
|---|---|
| `release_prep/FRONTEND_INVENTORY.md` | Inventories the frontend candidate and records author clearance for team contacts and photos. |
| `release_prep/SOURCE_SHA256SUMS.txt` | Pins the candidate source files. |
| `release_prep/PROPOSED_REPO_LAYOUT.md` | Maps the web and worker build contexts, database gaps, and historical model reconstruction. |
| `release_prep/BUILD_CHECK.md` | Records the install and migration trials and gives reader setup instructions. |
| `release_prep/EVIDENCE_MANIFEST.csv` | Maps evidence paths, archive membership, checksums, redistribution status, and dependent results. |
| `release_prep/scan_candidate.py` | Checks file digests and screens candidate content. |
| `release_prep/SECRET_SCAN.md` | Records the scanner’s scope and findings by path and category. |
| `revision_app/reports/B4_release_parity_audit_REPORT.md` | Summarizes parity, release blockers, and manuscript impact. |

## Behaviour before → after

The comparison is between rc.2 and B4’s captured working source. B4 itself changed release-preparation files.

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| Target Intelligence during a ChEMBL outage | Readiness-only weights raise `ZeroDivisionError`. | The composite is null and includes an explanation. Default weights returned 34.29 in both versions for the same fixture. | Ran both archived and candidate scorers offline. |
| Data Collection, AD Predict, and ModelBench | With production auth configured, anonymous compute requests require a bearer credential. The archive lacks the Next.js frontend. | The working Flask source permits the designated anonymous endpoints with configurable limits. The browser collection route also curates results before export. | Compared Flask auth and route implementations and read the Next.js collection route. This parity difference is missing from B4’s behaviour table. |
| Pooled QSAR labels | 31,193 historical groups. | 30,359 qualifier-aware groups, with 1,011 Active-to-Inactive transitions. | B1’s `table_3_pooled` JSON and report agree. B4’s 31,199 and 30,365 do not. |
| Local database setup | The first rc.2 migration fails on missing `public.ti_admin_settings`. | The working historical setup fails on missing `auth`. The separate fixture-backed replay passes all 22 SQL inputs. | Replayed all three cases in PGlite with filesystem writes disabled. |

## Commands run

| Command or check | Result |
|---|---|
| `git -C . diff -- release_prep/`, scoped and full `git status`, and ignored-file status | The scoped ordinary commands returned no entries. Ignored-file status exposed all seven B4 preparation files. The shared worktree also contains application changes, and Git status does not identify their authors. |
| ZIP inspection, SHA-256 checks, and service/experiment comparison | The rc.2 ZIP matched at 283,023 bytes, 151 files, and SHA-256 `0a33fdd73a326e2c455d1f75d45c0beb6fe99a2ed852f078d8c9b769c4f00582`. Module totals matched at 26 → 28 services and 29 → 30 experiments. All 96 rc.2 and 26 author-review ZIP manifest rows matched their membership claims and available digests. GitHub confirmed the tag and commit prefix. I could not independently retrieve the Zenodo record. [GitHub release](https://github.com/xHaMMaDy/Qsarify-Core/releases/tag/v0.1.0-rc.2) |
| Archived Target Intelligence evaluator, run in memory | Both frozen evaluations matched their archived JSON exactly across 20 cases each. All seven historical live-baseline aggregates matched. Confirmed frozen P@1 of 0.900, NDCG@10 of 0.806, normalization F1 of 0.468, guarded F1 of 0.377 at 19.5% coverage, and held-out F1 of 0.679 at 43.3% coverage. |
| Historical model and evidence checks | Confirmed 42,374 input rows, 2,058 model features, a five-descriptor scaler, and all six fingerprint matrix digests. The three archived RF seeds give balanced accuracy of 0.695 ± 0.014. Confirmed 1,279 BindingDB semantic exclusions and overlap counts of 72, 14, and one shared flag. |
| Inventory and scanner checks | Confirmed 582 source paths, 398 frontend files totaling 3,286,245 bytes, 183 evidence rows, and 47 evidence paths selected for scanning. Synthetic scanner checks reproduced the filename and regex defects below. The full content scan was not repeated. |
| `pip check`, lock comparison, and pytest | The two locks matched, all 61 pins matched the installed versions, and `pip check` passed. Four read-only pytest cases passed on each snapshot. Both full suites stopped at test-runtime directory creation, so the reported 171 and 234 passes and the two model-dependent contracts were not independently rerun. |
| Next.js build, lint, and TypeScript | The guarded build and `next lint` required writes. Direct ESLint reported zero errors and warnings across 285 files, and `pnpm exec tsc --noEmit --incremental false` passed. Dependencies were already present. Production build completion and standalone startup remain unverified. |

## Checks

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

## Open issues

The full-source download, complete Supabase bootstrap, current API specification, standalone build, and rights-cleared evidence deposit remain outstanding. The historical 40-row case CSV and figures PDF exist in the unpacked v3 directory and are absent from its ZIP. The named v4 Additional file 4 PDF is absent. The Zenodo download still needs an independent checksum check before relying on it in the submission.

## Manuscript impact

- **`05_declarations.md` — Availability and requirements.** Expand “A web browser for the hosted service” to “The hosted service requires a browser. A local installation also requires the matched Next.js frontend, the locked Python environment, a compatible Supabase base schema and migrations, and the fitted prediction bundle.”
- **`05_declarations.md` — Availability of data and materials.** Replace “That release contains the backend only” with “Version 0.1.0-rc.2 supplies the Flask backend, scientific runners, locked dependencies, and additive migrations. The browser, fitted prediction bundle, benchmark inputs, and complete database bootstrap are distributed separately or remain pending.” Add a successor citation only after verifying its download.
- **`02_implementation_methods.md` — Target Intelligence scoring.** After “If neither carries weight, the report shows the available scores and explains why it cannot give a composite,” add “The working application implements this fallback. The cited backend prerelease predates it.”
- **`supp_S2_reproducibility_map.md` — API, evaluation, and supplementary outputs.** Replace the API description with “The project archive contains a historical eight-path OpenAPI specification. It describes bearer-authenticated routes and omits the current Target Intelligence, Workspace, and anonymous quota contracts.” State that the tagged evaluator can rescore saved reports with the gold case CSV, and give verified download paths for those inputs when deposited. Preserve the frozen-source circularity and paired-question overlap limitations.
- **`05_declarations.md` — Additional files, and `03_results.md` — Supplementary Figures S1–S5.** Remove the Additional file 4 listing and its figure callouts until the PDF is attached and its numbering checked. Replace “Supplementary Figure S1 in Additional file 4 shows the case-level results” with “The archived evaluation JSON files listed in Additional file 1 record case-level scores and coverage.”
- **`03_results.md` — Pooled QSAR groups.** When presenting the qualifier-aware analysis, use “Qualifier-aware aggregation retained 30,359 target–compound groups. Of the previously Active groups, 1,011 became Inactive.” Keep 31,193 identified as the historical fit count and update Table 3 only from the matching rerun.