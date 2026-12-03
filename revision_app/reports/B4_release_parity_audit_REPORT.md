## Summary

The cited release is downloadable. Its 151 files provide a testable Flask backend, but a reader cannot recreate the hosted workflow from them. The browser, fitted model bundle, complete database bootstrap and scientific input datasets are missing. [Versioned source](https://github.com/xHaMMaDy/Qsarify-Core/releases/tag/v0.1.0-rc.2) · [Verified Zenodo download record](https://zenodo.org/records/22929583)  
The tagged evaluator reproduced both frozen Target Intelligence result files exactly when supplied with the author-held inputs. The working source changes scoring during ChEMBL outages and changes which bioactivity measurements enter training.  
The clean Python tests passed with one CPU worker. The frontend compiled and passed separate lint and type checks, but its production build stopped at worker creation. A fresh database could run the fixture-backed migration tests only.  
The per-case CSV and historical figures PDF exist in an unpacked v3 directory and are absent from its ZIP. The named v4 Additional file 4 is missing. B4 produced local audit materials only.

## Files changed

Paths are relative to the project root. The four prior inventories are under the read-only v4 manuscript directory. The following project-root files extend them.

| Path | Change |
|---|---|
| `release_prep/FRONTEND_INVENTORY.md` | Records the 398-file frontend snapshot, differences from the earlier inventory and team-directory clearance. |
| `release_prep/SOURCE_SHA256SUMS.txt` | Pins the 582 source, configuration and test inputs used for the candidate audit. |
| `release_prep/PROPOSED_REPO_LAYOUT.md` | Maps the web and worker build contexts, missing schema, API limitations and historical model reconstruction recipe. |
| [release_prep/BUILD_CHECK.md](<D:/AI Agents/VS Code/Qsarify.com/release_prep/BUILD_CHECK.md>) | Gives the clean-install transcript, failure diagnoses and corrected reader instructions. |
| [release_prep/EVIDENCE_MANIFEST.csv](<D:/AI Agents/VS Code/Qsarify.com/release_prep/EVIDENCE_MANIFEST.csv>) | Maps 183 entries to archive membership, local paths, available hashes, redistribution status and dependent results. |
| `release_prep/scan_candidate.py` | Checks the inventoried source and proposed results by digest and emits finding paths and categories. |
| `release_prep/SECRET_SCAN.md` | Records the 629-path scan, contact clearance and two evidence files needing path cleanup. |
| [revision_app/reports/B4_release_parity_audit_REPORT.md](<D:/AI Agents/VS Code/Qsarify.com/revision_app/reports/B4_release_parity_audit_REPORT.md>) | Records the audit, release blockers and proposed manuscript corrections. |

## Behaviour before → after

“Before” is the published tag at `939b5958a5a6ef3914b7f708046ae6a7e0809e98`. “After” is the source captured on 3 December at 13:39 UTC, including edits by parallel workers. B4 changed no application behaviour. All 26 tagged service modules and 29 experiment modules were compared with their working counterparts after newline normalization. The candidate has 28 and 30 respectively.

| Endpoint/UI or scientific operation | Before | After | Evidence |
|---|---|---|---|
| TI composite with unavailable ChEMBL | Divides by the two remaining weights even when their sum is zero. | Returns a null composite and an explanation for all-readiness weighting. Both versions returned 34.29 with default weights in the same fixture. | Direct offline calls to both versions of `target_intelligence._score_candidate`. |
| TI ranking | Sorts directly by descending composite. | Places unavailable scores last, ordered by accession. Equal numeric scores retain input order. | `target_intelligence.py` diff and endpoint regression. |
| Data Collection, AD Predict, and ModelBench | The auth-configured rc.2 backend requires a bearer credential for these compute routes | The candidate permits designated anonymous compute routes with configurable limits, and the browser collection route curates the stream before export | `backend/app.py` and `frontend/app/DataCollection/results/route.ts`. |
| Registered model lookup | Uses stored artifact paths. | Can derive the mounted path from an owner-validated storage key for older registrations. | New `artifact_storage.py` and its caller in `app.py`. |
| Hosted model-worker checksum | Request handler accepts an omitted checksum. | Strict hosted mode requires a 64-character lowercase hexadecimal checksum. | `isolated_model_worker_server.py` diff and worker Dockerfile. |
| Hosted model-worker operations | Handler supports validation, prediction and raw-feature prediction. | Strict hosted mode accepts validation and prediction only. | Same handler and Dockerfile. |
| Training queue selection | Polls all queued scopes. Children can be picked independently. | Poller selects single or parent runs. Direct child execution returns without claiming. | `workspace_training_jobs.py` diff. |
| Training with both architectures | Can claim before both children exist and fall back to the parent ID. | Waits for both child scopes and associates each result with its child ID. | Same module, both-architecture test. |
| ChEMBL activity labels | Numeric values can be treated as points regardless of qualifier. | Distinguishes points from directional bounds, excludes invalid or inconclusive observations from decisive labels, and emits point pIC50 only when supported. Generic numeric input without assay provenance has a legacy equality fallback. | New `activity_curation.py` and cutoff tests. |
| Compound aggregation | Benchmark takes the median of numeric measurements and thresholds it, including conflicting groups. | Groups by target and curated structure, requires agreement among decisive labels, and takes the median of point measurements. Retains supporting measurements, accepts JSON-encoded provenance and rejects malformed provenance. | `activity_curation.py`, `run_benchmark.py` and CSV round-trip regression. |
| Saved dataset curation | Canonicalizes structures row by row. | Activity datasets use the shared threshold and aggregation policy and report exclusion counts. | `dataset_curation.py` diff. |
| Study collection | Stores merged rows and reports the count as compounds. | Preserves fallback relation and resolved target ID, annotates raw assay rows, stores policy metadata and reports activity records. | `workspace_collection_jobs.py` diff. |
| Workspace preparation | Uses supplied rows and accepts a float-convertible regression value. | Recurates activity rows, rejects nonfinite regression labels, and records the curation audit against original input counts. | `workspace_preparation.py` diff. |
| Workspace training inputs | Prefers saved curated rows and does not retrieve the collection configuration for this operation. | Retrieves the configuration, prefers original assay evidence where available and recurates across selected datasets using target identity and collection threshold. | `target_intelligence_jobs.py` and `workspace_training_jobs.py` diffs. |
| Workspace training labels | Fallback can select a binary class for regression or pIC50 for classification. | Regression fallback uses finite pIC50. Classification fallback requires a supported class. | `workspace_training.py` diff. |
| Case-study acquisition | Does not harmonize qualifiers for the pooled benchmark. | Preserves fallback relation, annotates measurements and records the policy in the manifest. | `collect_case_study.py` diff. |
| Benchmark input and audit | Requires pre-existing classes and uses the selected one-hot column when supplied for grouping. | Can derive classes from activity data, checks units, prioritizes target name for grouping, and counts consistent class-only duplicates separately from excluded conflicts. | `run_benchmark.prepare_benchmark_frame` diff. |
| External validation | Writes zero scaffold overlap as a constant. | Measures overlap, stops on leakage, records training and external curation audits, and emits portable input paths. | `run_oecd_validation.py` diff. |
| Historical label reconciliation | No experiment to reattach the omitted qualifiers. | Joins by target and activity ID, checks molecule/value/unit agreement and reports label transitions. Its local output records 30,359 corrected pooled groups and 1,011 Active-to-Inactive transitions. | New `reconcile_activity_labels.py` and `b1-activity-qualifiers/label_reconciliation.json`. |

**Release parity.** The project-root `release_prep/` contains audit documents and manifests. “Indexed” means a path or digest is supplied there; readers still need the underlying file.

| Component | Published rc.2 | Working project | In release_prep | What the cited download provides |
|---|---|---|---|---|
| Next.js browser and proxy | Absent | Present | Indexed | No UI, reviewer demo or Next.js proxy. |
| Flask backend | Present | Present, revised | Indexed | Backend, jobs, dependency lock and tests at the historical revision. |
| Model worker | Python services only | Services and separate Space recipe | Indexed | Worker code without the hosted build context or mounted artifacts. |
| Built-in estimator | Builder only | Fitted random forest and metadata | Provenance and recipe | No fitted predictor or exact training CSV. |
| Descriptor scaler | Builder only | Fitted five-descriptor scaler in the same joblib payload | Provenance and recipe | No fitted scaling parameters. |
| Reference fingerprints | Packing and builder code | Pooled and five target-specific arrays in that payload | Digests and counts | No training reference arrays for the reported similarity flags. |
| Database | 12 V2 forward migrations, 12 operational rollbacks and a test fixture | Earlier schema pieces and migration verifier | SQL indexed, gaps documented | Additive migrations require pre-existing application tables and Supabase services. |
| Benchmark inputs | Small test fixture | Project and author-review datasets | Evidence manifest | No frozen TI inputs, pooled ChEMBL training CSV or BindingDB evaluation package. |
| Evaluation scripts | Scientific runners present | Runners plus archive support scripts and outputs | Indexed | Can score supplied inputs. The published source alone cannot reproduce the reported results. |
| API specification | Absent | Identical project and paper-artifact copies | Indexed | Local OpenAPI 3.1.0 document describes eight historical paths, each with bearer auth. TI, Workspace and anonymous 429 responses are omitted. |

## Commands run

| Command or check | Result |
|---|---|
| GitHub tag API, `git rev-parse`, `git ls-tree`, Zenodo download, ZIP member and SHA-256 comparison | Version DOI delivered the 283,023-byte ZIP, SHA-256 `0a33fdd73a326e2c455d1f75d45c0beb6fe99a2ed852f078d8c9b769c4f00582`. Paths match the tag. |
| `py -3.12 -m venv`, pip lock install, `pip check` | The initial online path stalled. After retrying a PyJWT download, an empty venv installed all 61 pinned wheels from a hash-verified wheelhouse. All versions matched. |
| `python -m pytest tests -q` from each scratch `backend/` | Default parallelism hit Windows process permissions. Tag: 166 passed, 5 failed, 2 skipped. Candidate: 228 passed, 6 failed, 2 skipped. With `LOKY_MAX_CPU_COUNT=1`: **171 passed, 2 skipped** and **234 passed, 2 skipped**, respectively. Both omitted model tests passed separately after adding the verified author-held payload. |
| `pnpm install --frozen-lockfile --ignore-scripts`, `pnpm build`, `pnpm lint`, `pnpm exec tsc --noEmit --incremental false` | Install, lint and TypeScript passed. Next.js 15.5.29 compiled, then worker creation failed with `spawn EPERM`. An independent Node IPC probe reproduced the error. Standalone startup remains unverified. |
| Empty PGlite databases and ordered migration replay | Tag foundation failed on missing `public.ti_admin_settings`. Working historical setup failed on missing `auth`. A separate fixture-backed DB passed all 22 SQL inputs, including assertions, after omitting the psql-only client directive. |
| Tagged `evaluate_target_intelligence_benchmark.py` against three local report sets | Each evaluated 20 cases. Frozen-source and selective-held-out output matched the archived JSON exactly. All seven archived live-baseline aggregate metrics matched; the current evaluator also emits selective fields. |
| Hash and payload inspection, CSV/PDF path checks, `scan_candidate.py` | The source CSV and historical model match the local paper-artifact ZIP. All six packed reference matrices match their metadata digests. Scanned 582 candidate source files and 47 numerical evidence files. No recognized provider credential or private-key header matched. |

## Checks

**Evidence readers need.** The file-level manifest gives the exact path, archive membership, available local digest, rights disposition and dependent result for each entry. An archive name in the manuscript is insufficient to obtain a private file.

| Evidence | What was located and what can be shared | Result depending on it |
|---|---|---|
| TI questions, gold identifiers, snapshots and ranked reports | Author-review ZIP has the mapped inputs. Full snapshot/report JSONLs contain literature excerpts. Hold them pending record-level clearance or provide an identifier-based edition. Gold notes and reviewer fields need separate clearance. | Frozen P@1 0.900, NDCG@10 0.806, exact F1 0.468, worked BACE1 score 96.4. |
| Live and frozen metrics, per-case results | Project live reports and metrics exist. Both frozen metric JSONs include case-level results. The unpacked historical CSV contains 20 guarded and 20 held-out rows and is absent from its ZIP. Licence the numerical products separately. Calibration training also requires `candidate_role_review_set.v1.reviewed.csv`; permission for reviewer material is unverified. | Live NDCG@10 0.185; guarded selective F1 0.377 at 19.5% coverage; held-out F1 0.679 at 43.3%. |
| QSAR pooled CSV, manifests, runs and diagnostics | Located the mapped files and per-seed directories. ChEMBL-derived records require attribution and applicable share-alike terms. Project numerical outputs require an explicit release licence. | Historical 42,374 inputs, 31,193 model groups, Table 3 RF balanced accuracy 0.695 ± 0.014, sensitivity analyses and per-target coverage. |
| BindingDB manifests, final audit and target evidence | Located all four named manifests and both output JSONs. Source-specific redistribution terms still need documenting. Both output JSONs contain absolute workstation paths. | 1,279 assay exclusions, 72 article flags, 14 compound flags, one overlap, final zero shared DOI/PMID, Table 4 performance. |
| Separate ChEMBL record audit | Manifest and summary exist in the author-review ZIP. Apply ChEMBL attribution and licence to derived records. | 154,965 raw records, 100,840 retained before aggregation, 73,525 groups in this separate audit. |
| Supplementary figures | Historical `Additional_file_1_QSARify_supplementary_figures.pdf` exists in the unpacked v3 journal-format folder, outside its ZIP. No v4 `Additional_file_4_QSARify_supplementary_figures.pdf` was located. | Case-level plot and interface screens cited as Figures S1–S5. |

**Model equivalence.** The historical 200-tree, seed-42 forest accepts 2,058 features. Its pooled reference matrix is 31,193 × 256 bytes. The verified model hash begins `50cf46e3`, and the input hash begins `8a06f0d7`. The preparation recipe specifies the full hashes, target order, locked environment, build command and validation checks. To reproduce the historical model, supply the exact cleared CSV with the tagged curation code or a separately cleared verified bundle. A model built under the revised qualifier policy needs a new identity, scaler, reference matrices and validation. B4 inspected the historical fitted payload; it did not refit it or inspect hosted model bytes.

**Orchestrator acceptance steps**

1. Freeze the reviewed source and rebuild the export. On a clean, process-capable machine, run the documented lock installs, backend tests, frontend production build and standalone startup. Bootstrap a new disposable local Supabase stack using a versioned base schema followed by ordered forward migrations. Verify the actual auth, database, storage and Realtime paths. Keep the shared staging database out of bootstrap testing.
2. On staging, record the web and worker revisions and installed model digest. In a fresh browser with no cookies, open Data Collection, collect AChE `P22303` at 10,000 nM and inspect the completed stream and exported CSV. On `/ADPredictModel`, predict the supplied Donepezil example for AChE and verify a class, confidence and domain flag. In ModelBench, upload the 40-row `backend/tests/fixtures/benchmark_fixture.csv`, process the SMILES/classes, train a supported classifier and verify task completion and rendered metrics.
3. On an isolated staging fixture, use the unavailable-ChEMBL stub in `test_target_intelligence.py` with weights 0/0/1. Check HTTP 200, numeric candidates first, nulls last in accession order and the explanatory reason. For a seeded synthetic study, carry an eligible target to collection, compare reported and collected target IDs, reopen the saved report and dataset version, and verify the registered model through the checksum-enforcing worker. Remove the synthetic records and artifacts.
4. Download the final source and evidence packages as an anonymous reader. Recheck their hashes, extract each manifest path, replay the three TI evaluations, and open the per-case CSV and final figures PDF. Record the version DOI and matching deployment revisions only after these checks pass.

## Open issues

The full-source release, complete Supabase bootstrap, verified standalone build, current API specification, seeded referee handoff and versioned evidence deposit remain outstanding. The historical tag and Zenodo DOI are valid for the backend release. The live handoff and current hosted status were outside this local audit. The 1 December failure report predates the fixes and subsequent anonymous checks recorded at web revision `ac038a8` in v4 changelog entries 46–47.

The model binary, PubMed excerpts, independent labels and BindingDB-derived material do not have blanket redistribution clearance in the records inspected. The author decision already covers the seven team contacts and photos. Concurrent B1/B2 edits require a final hash comparison and clean retest after review. The B1 reconciliation and historical model metadata both record 31,193 legacy pooled groups. The qualifier-aware run retained 30,359 groups. The project’s local Git exclude rule hides the new root `release_prep/` files from ordinary `git status`; the orchestrator must select the seven listed files explicitly when committing the reviewed audit.

## Manuscript impact

Manuscript synchronization is **pending**. The following replacements describe what can be verified today.

| Section and current wording | Proposed replacement |
|---|---|
| `05_declarations.md`, Availability and requirements: “Source repository: Qsarify-Core (backend only) [70]” | “The downloadable MIT-licensed release, v0.1.0-rc.2 (939b5958), contains the Flask backend, scientific runners and additive Workspace migrations. Running the browser workflow locally also requires the matched frontend, a compatible Supabase schema and the fitted prediction bundle.” |
| Availability of data and materials: “That release contains the backend only.” and “The authors plan to release the browser application source under the same licence in version 0.2.0 and archive it on Zenodo” | “Zenodo version DOI 10.5281/zenodo.22929583 archives backend prerelease 0.1.0-rc.2. It omits the fitted forest, descriptor scaler, reference fingerprints, benchmark datasets and complete database bootstrap. Its Target Intelligence scorer predates the unavailable-score handling described in Methods.” Replace the planned-version text with the verified successor citation after publication. |
| Availability of data and materials: “The public supplementary file set will be selected after the rights review” | “The archived numerical outputs support offline rescoring of saved reports. Full report regeneration additionally requires literature snapshots and external identifier lookups. Redistribution of abstract text and independent reviewer labels depends on the applicable permissions.” Add the public results DOI, contents and licence when verified. Retain the paired-question overlap and frozen-source circularity limitations. |
| Additional files: “The file presents case-level selective normalization performance and coverage, aggregate benchmark results and screenshots of public interfaces.” | Until the named PDF is attached, remove the Additional file 4 listing and dependent figure callouts. After checking the actual figure numbering, use “Additional file 4 contains the per-case selective F1 and coverage plot and the public-interface panels identified in its captions.” Update the corresponding sentences in `03_results.md`. |
| `supp_S2_reproducibility_map.md`: “Locations below are relative to the named archive.” | “The public code paths refer to v0.1.0-rc.2. Project and author-review paths refer to separate holdings. The historical figures PDF and 40-row case-metrics CSV occur in the unpacked v3 journal-format directory and are absent from its ZIP.” Replace private paths with verified download locations for the final deposit. |
| Map, API and regeneration rows: “Machine-readable descriptions of the retrieval, training, prediction, and job-status interfaces” and “To regenerate reports, use `backend/experiments/generate_frozen_source_reports.py` in the released backend layout” | “The project archive contains a historical eight-path API document. The released evaluator can rescore saved reports using the gold case CSV. Generating reports needs the case CSV and literature snapshots outside the tag and performs live UniProt and ChEMBL lookups.” |
| Map, QSAR case-study row: “The pooled input has SHA-256 `8a06f0d7b0eb66417eeffb1def27da0404698f7d8a64f92f1dc88baa85bc6529`.” | “This digest identifies the historical pooled input used with the numeric-only curation policy. Reconstruction of the qualifier-aware analysis also requires matched assay provenance and a separately identified version of the curation code, input and results.” Preserve the historical digest when citing the original fit. |
