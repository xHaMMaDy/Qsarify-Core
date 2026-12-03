## 1. Summary

Refitted the AD Predict candidate on 30,359 qualifier-aware target–compound groups, with 22,903 Active and 7,456 Inactive.  
The candidate uses the existing builder with 200 trees, seed 42 and the saved 10,000 nM cutoff.  
The candidate matched the Flask feature contract. Three of 35 example classes changed, and one example changed domain status.  
The worker’s 310-test run used the legacy bundled fixture. The follow-up suite passed 311 tests, including the bundled-model contract for both the legacy and corrected fixtures.

## 2. Files changed

The paths below are relative to `backend/experiments/b8-refit/`.

- `export_corrected.py` regenerates the CSV from committed activity curation, preserving source measurements and the saved cutoff.
- `corrected_training.csv` contains one row per retained group with recomputed labels and point estimates where supported.
- `final_tuned_model.pkl` contains the fitted random forest, descriptor scaler, and pooled and per-target reference fingerprints.
- `final_tuned_model.metadata.json` records the candidate's input and model checksums, feature contract, training counts and software versions.
- `benchmark_corrected.py` runs the committed scaffold protocol with a 200-tree forest added to the requested models.
- `benchmark-random-forest/repeated_summary.json` aggregates the seed metrics and partition audit.
- `benchmark-random-forest/seed-13/manifest.json` records seed 13 configuration and partition.
- `benchmark-random-forest/seed-13/results.json` records seed 13 model settings and metrics.
- `benchmark-random-forest/seed-42/manifest.json` records seed 42 configuration and partition.
- `benchmark-random-forest/seed-42/results.json` records seed 42 model settings and metrics.
- `benchmark-random-forest/seed-77/manifest.json` records seed 77 configuration and partition.
- `benchmark-random-forest/seed-77/results.json` records seed 77 model settings and metrics.
- `diagnostics-seed-42/manifest.json` records the corrected applicability-domain diagnostic protocol and summaries.
- `diagnostics-seed-42/applicability_domain_summary.json` records pooled and target-specific similarity and coverage.
- `diagnostics-seed-42/applicability_domain_performance.json` records performance by target and flag.
- `diagnostics-seed-42/calibration_bins.json` records split-model calibration diagnostics.
- `diagnostics-seed-42/per_target_metrics.json` records the split model's target-level metrics.
- `diagnostics-seed-42/seed-42-randomforest-test-predictions.csv` records the split model's held-out predictions and similarities.
- `verify_artifacts.py` checks both binaries against Flask and compares their predictions and reference coverage.
- `artifact_comparison.json` records all example responses, model digests and the paired BindingDB coverage counts.

`revision_app/reports/B8_refit_served_model_REPORT.md` records the work, checks and manuscript wording.

## 3. Behaviour before → after

| Endpoint/UI | Before | After with candidate | Evidence |
|---|---|---|---|
| `POST /api/predict`, AD Predict single compound and All Targets | Legacy full-data forest and reference sets based on numeric-median labels | Qualifier-aware full-data forest, descriptor scaler and reference sets with the same request and response fields | Flask test client, `artifact_comparison.json` |
| `POST /api/predict`, AD Predict batch | Previously fitted outputs by requested target | Same per-compound predictions as the candidate's All Targets results for the equivalent requests | `verify_artifacts.py` |
| AD Predict confidence and domain flag | Highest class probability and maximum Tanimoto to the requested target's legacy training references | Confidence changed in 33 of 35 example pairs, and one flag changed under the existing thresholds | `artifact_comparison.json`, examples and paired BindingDB panel |

**Artefact comparison**

| Item | Legacy bundled artefact | Corrected full-data candidate |
|---|---:|---:|
| Training rows | 31,193 | 30,359 |
| Active | 24,560 | 22,903 |
| Inactive | 6,633 | 7,456 |
| AChE (P22303) | 6,640 | 6,501 |
| BACE1 (P56817) | 8,679 | 8,476 |
| COX-2 (P35354) | 5,312 | 5,172 |
| MAO-B (P27338) | 6,030 | 5,763 |
| VISFATIN/NAMPT (P43490) | 4,532 | 4,447 |
| Features | 2,058 | 2,058 |
| Seed / trees / cutoff | 42 / 200 / 10,000 nM | 42 / 200 / 10,000 nM |
| Python / NumPy / pandas | 3.12.0 / 2.4.4 / 3.0.3 | 3.12.0 / 2.4.4 / 3.0.3 |
| RDKit / scikit-learn | 2026.03.1 / 1.8.0 | 2026.03.1 / 1.8.0 |
| joblib | Version absent from sidecar | Version absent from sidecar |
| Training input SHA-256 | `8a06f0d7b0eb66417eeffb1def27da0404698f7d8a64f92f1dc88baa85bc6529` | `6fad2c3b1dceab7a0a78a273565ab25bb3989bd9bf3bb952065f30976a9de3df` |
| Model SHA-256 | `50cf46e3bdd2cc5664471061e1c822cec1acce0ae44578cb6c150b1581cbba67` | `3b925f18a790b3cda8b7ea5c491f82a9c10f70cb80385e86a714a87bde7e7890` |

The raw qualifier-enriched source SHA-256 is `077c04118f4a0c0d2ac63b21c3007eab06bc32a120eabc124522ac8ad97587ae`. The export recomputed labels and pIC50 and stored the source measurements as JSON for reimport. B1 records 1,011 Active-to-Inactive transitions and 834 exclusions, including 342 conflicting groups. The candidate metadata records `input_rows = 30,359` and `invalid_activity_rows = 0` for the curated export, while the raw-input audit records 42,374 rows and 55 missing or non-positive activity rows. Both binaries loaded with joblib 1.5.3 in the verification environment.

Both artefacts matched `smiles_to_features` on all five positions in the target block. The 2,058 inputs are 2,048 radius-3 Morgan bits, five one-hot categories ordered AChE, BACE1, COX-2, MAO-B, VISFATIN, then the stored-standard-scaler outputs ordered `MolWt`, `MolLogP`, `NumHDonors`, `NumHAcceptors`, `TPSA`. The loader and prediction tests validated the estimator's column names, dimensions and target-specific payloads.

**Repeated scaffold-disjoint benchmark against corrected Table 3**

Mean ± sample standard deviation across split seeds 13, 42 and 77. The held-out partitions contained 5,827, 5,879 and 5,968 groups, respectively, with zero scaffold overlap in each run. The forests used estimator seed 42 in every split, as in the archived protocol. PR-AUC is average precision.

| Model and source | Accuracy | Balanced accuracy | Precision | Recall | F1 | MCC | ROC-AUC | PR-AUC |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Table 3 · Logistic regression | 0.7980 ± 0.0015 | 0.6670 ± 0.0083 | 0.8349 ± 0.0083 | 0.9165 ± 0.0098 | 0.8737 ± 0.0003 | 0.3851 ± 0.0094 | 0.8310 ± 0.0031 | 0.9411 ± 0.0040 |
| Table 3 · Random forest, 100 trees | 0.8460 ± 0.0047 | 0.7178 ± 0.0037 | 0.8545 ± 0.0038 | 0.9618 ± 0.0031 | 0.9050 ± 0.0034 | 0.5317 ± 0.0096 | 0.8963 ± 0.0021 | 0.9634 ± 0.0014 |
| Table 3 · Gradient boosting | 0.8000 ± 0.0032 | 0.6123 ± 0.0129 | 0.8070 ± 0.0036 | 0.9697 ± 0.0061 | 0.8809 ± 0.0012 | 0.3450 ± 0.0331 | 0.8277 ± 0.0104 | 0.9404 ± 0.0011 |
| B8 replay · Random forest, 100 trees | 0.8460 ± 0.0047 | 0.7178 ± 0.0037 | 0.8545 ± 0.0038 | 0.9618 ± 0.0031 | 0.9050 ± 0.0034 | 0.5317 ± 0.0096 | 0.8963 ± 0.0021 | 0.9634 ± 0.0014 |
| B8 replay · Random forest, 200 trees | 0.8475 ± 0.0046 | 0.7194 ± 0.0035 | 0.8551 ± 0.0038 | 0.9632 ± 0.0032 | 0.9059 ± 0.0033 | 0.5365 ± 0.0103 | 0.8996 ± 0.0025 | 0.9649 ± 0.0014 |
| Majority-class baseline · Table 3 and B8 | 0.7626 ± 0.0060 | 0.5000 | 0.7626 ± 0.0060 | 1.0000 | 0.8653 ± 0.0038 | 0.0000 | 0.5000 (reference) | 0.7626 ± 0.0060 |

The 100-tree replay matched the archived metrics and split audits exactly. The 200-tree forest scored slightly higher on all eight metrics in every split. It had lower mean recall than the archived gradient booster and the always-Active baseline. Full-precision values by seed are in `benchmark-random-forest/repeated_summary.json`.

These held-out metrics characterise the training pipeline. Accuracy of the full-data candidate remains unmeasured. The benchmark refits each forest on the training partition with Table 3's mean imputer. The candidate was fitted to all corrected groups with a standard scaler for the five descriptors.

**AD Predict examples**

Each cell gives the predicted class, confidence rounded to three decimals and applicability-domain status. Confidence is the probability of the displayed class. Domain abbreviations are `IN_DOMAIN` (in), `BORDERLINE` (borderline) and `OUT_OF_DOMAIN` (out). The names and SMILES are from the checkout's `frontend/lib/constants.ts`. Full response values are in `artifact_comparison.json`.

| Example | Target | Legacy class / probability / domain | Refit class / probability / domain |
|---|---|---|---|
| Donepezil | AChE | Active / 0.880 / in | Active / 0.745 / in |
| Donepezil | BACE1 | Active / 0.915 / in | Active / 0.865 / in |
| Donepezil | COX-2 | Active / 0.760 / out | Active / 0.645 / out |
| Donepezil | MAO-B | Inactive / 0.665 / in | Inactive / 0.625 / in |
| Donepezil | VISFATIN | Active / 0.800 / out | Active / 0.715 / out |
| Rivastigmine | AChE | Active / 0.735 / in | Inactive / 0.807 / in |
| Rivastigmine | BACE1 | Inactive / 0.500 / out | Inactive / 0.769 / out |
| Rivastigmine | COX-2 | Inactive / 0.500 / out | Inactive / 0.810 / out |
| Rivastigmine | MAO-B | Inactive / 0.750 / in | Inactive / 0.815 / in |
| Rivastigmine | VISFATIN | Active / 0.615 / out | Inactive / 0.680 / out |
| Galantamine | AChE | Active / 0.927 / in | Active / 0.786 / in |
| Galantamine | BACE1 | Active / 0.859 / out | Active / 0.730 / out |
| Galantamine | COX-2 | Active / 0.885 / out | Active / 0.767 / out |
| Galantamine | MAO-B | Active / 0.850 / out | Active / 0.730 / out |
| Galantamine | VISFATIN | Active / 0.899 / out | Active / 0.772 / out |
| Memantine | AChE | Active / 0.767 / in | Active / 0.785 / in |
| Memantine | BACE1 | Active / 0.700 / out | Active / 0.700 / out |
| Memantine | COX-2 | Active / 0.772 / out | Active / 0.755 / out |
| Memantine | MAO-B | Active / 0.718 / out | Active / 0.725 / out |
| Memantine | VISFATIN | Active / 0.792 / out | Active / 0.775 / out |
| Celecoxib | AChE | Active / 0.990 / out | Active / 0.940 / out |
| Celecoxib | BACE1 | Active / 0.975 / out | Active / 0.925 / out |
| Celecoxib | COX-2 | Active / 1.000 / in | Active / 0.980 / in |
| Celecoxib | MAO-B | Active / 0.960 / out | Active / 0.910 / out |
| Celecoxib | VISFATIN | Active / 0.990 / out | Active / 0.955 / out |
| Tacrine | AChE | Active / 0.995 / in | Active / 0.995 / in |
| Tacrine | BACE1 | Active / 0.865 / borderline | Active / 0.890 / borderline |
| Tacrine | COX-2 | Active / 0.955 / out | Active / 0.925 / out |
| Tacrine | MAO-B | Active / 0.895 / borderline | Active / 0.850 / borderline |
| Tacrine | VISFATIN | Active / 0.945 / out | Active / 0.895 / out |
| Rasagiline | AChE | Inactive / 0.705 / in | Active / 0.739 / borderline |
| Rasagiline | BACE1 | Active / 0.530 / out | Active / 0.724 / out |
| Rasagiline | COX-2 | Active / 0.574 / out | Active / 0.749 / out |
| Rasagiline | MAO-B | Active / 0.904 / in | Active / 0.824 / in |
| Rasagiline | VISFATIN | Active / 0.694 / out | Active / 0.774 / out |

Rivastigmine–AChE and Rivastigmine–VISFATIN changed from Active to Inactive. Rasagiline–AChE changed from Inactive to Active and moved from in domain to borderline as maximum similarity fell from 1.000 to 0.420. Confidence changed in 33 of 35 pairs and maximum similarity changed in five.

**Applicability-domain coverage**

Both full-data artefacts scored the same 309 curated target–compound groups from the archived BindingDB panel. The input SHA-256 is `e8e356c46f71b38a4405e4b75bfedee12d1d30c5bf2cae879e7e488d6928fe9e`. Each numerator counts queries with maximum same-target Morgan/Tanimoto similarity ≥0.50. The common subset excludes queries with a similarity of 1.0 to either artefact. A perfect fingerprint match need not identify the same structure. This comparison measures coverage for the bundled models. Table 4 evaluates separate target-specific estimators.

| Target | Legacy full references | Refit full references | Exact matches legacy / refit | Legacy on common subset | Refit on common subset |
|---|---:|---:|---:|---:|---:|
| AChE | 27/115 (0.235) | 27/115 (0.235) | 2 / 2 | 25/113 (0.221) | 25/113 (0.221) |
| BACE1 | 69/108 (0.639) | 69/108 (0.639) | 5 / 5 | 64/103 (0.621) | 64/103 (0.621) |
| COX-2 | 14/35 (0.400) | 14/35 (0.400) | 0 / 0 | 14/35 (0.400) | 14/35 (0.400) |
| MAO-B | 26/45 (0.578) | 26/45 (0.578) | 1 / 1 | 25/44 (0.568) | 25/44 (0.568) |
| VISFATIN | 6/6 (1.000) | 6/6 (1.000) | 0 / 0 | 6/6 (1.000) | 6/6 (1.000) |

In-domain coverage agreed for all five targets. For BACE1, the borderline count moved from 27 to 26 and the out-of-domain count moved from 12 to 13. The other four targets had the same counts in each status.

**Seed-42 scaffold diagnostic for the manuscript**

| Target | Legacy numeric-median labels | Corrected qualifier-aware labels |
|---|---:|---:|
| AChE | 893/1,213 (0.736) | 852/1,165 (0.731) |
| BACE1 | 1,591/1,723 (0.923) | 1,441/1,596 (0.903) |
| COX-2 | 484/783 (0.618) | 460/940 (0.489) |
| MAO-B | 798/1,103 (0.723) | 653/1,070 (0.610) |
| VISFATIN | 872/905 (0.964) | 1,097/1,108 (0.990) |

The corrected range is **0.489–0.990**. The manuscript's **0.618–0.964** is the historical numeric-median result with relation qualifiers ignored. Both diagnostics use their respective scaffold-training partitions as references. The query and reference compositions changed between the two splits, so this comparison reflects both changes. Coverage fell for AChE, BACE1, COX-2 and MAO-B and rose for VISFATIN.

## 4. Commands run

The scientific runs used `backend/.venv/Scripts/python.exe`, `PYTHON_DOTENV_DISABLED=1`, `PYTHONDONTWRITEBYTECODE=1`, and temporary Flask runtime directories. The fit and classifier runs used `JOBLIB_MULTIPROCESSING=0` for Windows sandbox compatibility. This restricted execution parallelism and retained the saved estimator settings.

```powershell
$py = 'backend/.venv/Scripts/python.exe'
$b8 = 'backend/experiments/b8-refit'
& $py "$b8/export_corrected.py"
& $py -c "import runpy; from rdkit import RDLogger; RDLogger.DisableLog('rdApp.warning'); runpy.run_path('backend/experiments/build_builtin_ad_model.py', run_name='__main__')" --input "$b8/corrected_training.csv" --output-model "$b8/final_tuned_model.pkl" --output-metadata "$b8/final_tuned_model.metadata.json"
& $py "$b8/benchmark_corrected.py" --input "$b8/corrected_training.csv" --output "$b8/benchmark-random-forest" --one-hot-column target_name --seeds 13,42,77 --models RandomForestClassifier
& $py -c "import runpy; from rdkit import RDLogger; RDLogger.DisableLog('rdApp.warning'); runpy.run_path('backend/experiments/run_validation_diagnostics.py', run_name='__main__')" --input "$b8/corrected_training.csv" --output "$b8/diagnostics-seed-42"
& $py "$b8/verify_artifacts.py"
```

- The resumed run reused the completed export, fit, seed-42 diagnostics, artefact verification and seed-13 results from the earlier attempt. It ran seeds 42 and 77 and aggregated all three seed files with `run_repeated_benchmark.py`. Running `--seeds 42,77` on its own produces a two-seed summary. Use the command above for a clean three-seed reproduction.
- The follow-up reran the export, artefact verifier and all three benchmark seeds. The export matched its reviewed checksum, all per-seed results matched byte for byte, and the summaries matched after excluding run timestamps.
- The fresh benchmark replay fits both forests and evaluates the majority-class baseline. The logistic regression and gradient boosting rows come from the corrected Table 3 archive.
- `Get-FileHash -Algorithm SHA256` verified both models, both raw pooled inputs, the corrected export and the BindingDB panel. `importlib.metadata.version` checked the installed scientific libraries against the metadata and deployment lock.
- The worker’s 310-test run used the legacy bundled fixture. The follow-up contract run passed **2 tests**, covering both the legacy binary and the corrected candidate. The follow-up `python -m pytest tests -q -o cache_dir=experiments/b8-refit/.pytest_cache` from `backend/` passed **311 tests** in 24.50 seconds, with three logistic-regression convergence warnings. The runs used `JOBLIB_MULTIPROCESSING=0` and `PYTHON_DOTENV_DISABLED=1`.
- `pnpm lint` passed in an isolated frontend copy with the checkout's installed dependencies. `pnpm exec tsc --noEmit` also passed. The frozen install was unnecessary because `frontend/node_modules` exists.
- `pnpm build` in an isolated copy initially failed at worker startup with `spawn EPERM`. It exited 0 after enabling worker threads and using the default child-process JSON serialization for static export arguments in that copy. Compilation, type checks, lint and page generation completed. Standalone packaging warned that Windows denied the `node_modules` symlink, so the standalone package requires verification in staging.

## 5. Checks

- Verified both model hashes, Flask loader validation, the 2,058-column feature layout and class ordering, target-specific domain scope, anonymous All Targets requests, and batch agreement for the first example. The artefact verification deserialised both binaries and passed each payload through the Flask loader's validation without changing its fixed path. Checked CSV group uniqueness, source-measurement provenance and point-estimate fields. The reimported input digest and class counts match the export.
- Staging step 1. Copy the candidate binary and sidecar to `backend/Model/` in the orchestrator's web release checkout. Set the sidecar's `model.path` to `backend/Model/final_tuned_model.pkl`. Verify the binary against the candidate SHA-256 above with `Get-FileHash -Algorithm SHA256 -LiteralPath backend/Model/final_tuned_model.pkl`. From `backend/`, run `python -m pytest tests/test_qsarify_contracts.py::test_builtin_model_metadata_matches_prediction_contract[bundled] -q`, then `python -m pytest tests -q`. Run `pnpm build` from `frontend/` with the standard release configuration.
- Staging step 2. From the release checkout root, run `python deploy/huggingface/release_space.py --target staging --path backend/Model/final_tuned_model.pkl --path backend/Model/final_tuned_model.metadata.json --apply`. Check the web staging startup logs for `Model file loaded successfully`.
- Staging step 3. Open `/ADPredictModel` signed out. Select each of the seven examples with **All Targets** selected. Expect HTTP 200 and five targets per response. Confirm class and confidence in the UI. Inspect the `/api/predict` response for domain status, maximum similarity, reference scope and reference target. Compare all 35 target results, including class and confidence, with `artifact_comparison.json` under `examples.refit`, using an absolute tolerance of `1e-8` for confidence and similarity.
- Staging step 4. Paste the archived Donepezil SMILES from `artifact_comparison.json` into Batch Prediction with AChE selected. Expect Active, confidence 0.745 and `IN_DOMAIN` in the response. After promotion, repeat the signed-out prediction checks on `qsarify.com` and `www.qsarify.com`.

## 6. Open issues

- The candidate awaits release review and staging verification. `git check-ignore -v` identified the local `**/*.pkl` exclusion, so explicitly include the candidate binary if the orchestrator packages it through git.
- Verify the standalone frontend package and candidate predictions on staging. The Flask client tests cover the current checkout.
- The early December 1 test failed. After production release `ac038a8`, anonymous prediction and ChEMBL streaming were verified on both hostnames later that day. Retain the December 1 statement and record the candidate’s release check separately. [Changelog entries 46–47](<../../Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/CHANGELOG_v4.md#L122>)
- The sandbox rejected deletion of the isolated build-check directory. The temporary copy is under the ignored `backend/experiments/b8-refit/.next/` path.

## 7. Manuscript impact

Use the proposed deployment wording once staging and production checks pass. The historical docking exports and Table 4 use their own model versions.

**`02_implementation_methods.md` · Overview and Table 2**

- “Target Intelligence retrieves and ranks candidate targets, Data Collection assembles ChEMBL bioactivity datasets, ModelBench trains and compares classifiers, AD Predict screens compounds against the bundled Alzheimer disease model, and Model Playground runs inference with approved workspace models or configured custom estimators.” → “Target Intelligence retrieves and ranks candidate targets, Data Collection assembles ChEMBL bioactivity datasets, ModelBench trains and compares classifiers, AD Predict screens compounds with the bundled five-target random forest fitted to the curated Alzheimer disease case-study data, and Model Playground runs inference with approved workspace models or configured custom estimators.”
- “Active/Inactive label, model confidence score, and applicability-domain status for built-in screening” → “Active/Inactive label, maximum estimated class probability, and target-specific applicability-domain status for built-in screening.”

**`02_implementation_methods.md` · Curation and Data and features**

- “In the pooled case study, benchmark inputs must use nM units. Positive finite activity measurements with valid curated structures are grouped by target and canonical SMILES.” → “The pooled case study uses activity measurements in nM. For the benchmark and bundled model, positive finite measurements with valid curated structures are grouped by target and canonical SMILES.”
- “At the 10,000 nM cutoff, point measurements (`=` or `~`) at or below the cutoff support an Active label, and those above it support an Inactive label. A censored lower bound (`>` or `>=`) at or above the cutoff supports only an Inactive label. A censored upper bound (`<` or `<=`) at or below the cutoff supports only an Active label. Censored observations contribute no point value.” → Retain these rules and apply the preceding scope wording to both fits.
- “When decisive evidence disagrees, the entire target–structure group is excluded and counted as a conflict. Groups with solely inconclusive evidence are also excluded. For retained groups, the median uses point measurements only, and groups supported solely by decisive bounds receive a label without a point estimate.” → Retain these group rules. The corrected export implements them.
- “The case study used radius 3. Descriptors used in the case study include molecular weight, LogP, hydrogen-bond donor and acceptor counts, and topological polar surface area.” → “The case-study benchmark and bundled model use radius-3 Morgan fingerprints, molecular weight, LogP, hydrogen-bond donor and acceptor counts, and topological polar surface area.”

**`02_implementation_methods.md` · AD Predict and Model Playground**

- “AD Predict supports MAO-B (P27338), COX-2 (P35354), VISFATIN (P43490), BACE1 (P56817), and AChE (P22303).” → Retain this sentence. Add “The bundled 200-tree random forest was fitted with seed 42 to all 30,359 groups retained by the qualifier-aware curation at 10,000 nM, including 22,903 Active and 7,456 Inactive groups. The scaffold-disjoint evaluation refitted the classifiers separately in each training partition.”
- “The bundled inference pipeline concatenates a 2,048-bit Morgan fingerprint of radius 3, a target one-hot vector ordered AChE, BACE1, COX-2, MAO-B, and VISFATIN, and the five descriptors transformed by the stored standard scaler.” → “The bundled model's 2,058 inputs begin with a 2,048-bit radius-3 Morgan fingerprint, followed by one-hot indicators for AChE, BACE1, COX-2, MAO-B and VISFATIN, then standardised molecular weight, LogP, hydrogen-bond donor count, hydrogen-bond acceptor count and topological polar surface area.”
- “It returns a label and uses the maximum class probability from the estimator as a model confidence score.” → “AD Predict returns an Active or Inactive label and uses the larger of the forest's two estimated class probabilities as its confidence score.”
- “AD Predict uses a nearest-neighbour applicability-domain approach [65].” → “AD Predict uses nearest-neighbour similarity to characterise its applicability domain [65].”
- “It calculates maximum Morgan/Tanimoto similarity to the target-specific training reference set when available, with the pooled set as fallback.” → “For each supported target, it reports the maximum Morgan/Tanimoto similarity to that target's retained groups in the fitted model. The implementation uses the pooled references as a fallback when an artefact lacks target-specific references.”
- “The response identifies the reference scope.” → “The response identifies the reference scope and requested target.”
- “Both confidence and similarity status are screening indicators.” → “These fields describe the estimator's class score and the query's proximity to the training chemistry.”
- “The prediction interfaces support single and batch inputs and provide two-dimensional depictions for qualitative inspection.” → Retain this description of the interface.

**`02_implementation_methods.md` · Target selection, library and QSAR predictions**

- “QSARify exported library predictions for AChE and BACE1. The browser model version used for these exports is unknown.” → “QSARify exported library predictions for AChE and BACE1 using a historical browser model of unknown version.” This statement describes the historical exports. The docking analysis continues to use those exports and the separately calibrated retrospective model specified in Methods.

**`03_results.md` · Pooled case study and scope**

- “The case study exercised target mapping and multi-target prediction for MAO-B, COX-2, VISFATIN, BACE1 and AChE.” → “The case study exercised target mapping and multi-target prediction for MAO-B, COX-2, VISFATIN, BACE1 and AChE, the five targets supported by the bundled predictor.”
- “Of 42,374 ChEMBL input records, 42,197 passed the activity and structure filters.” → Retain as the audit of raw input records.
- “Curation retained 30,359 target–compound groups for modelling, comprising 22,903 Active and 7,456 Inactive groups.” → “Qualifier-aware curation retained 30,359 target–compound groups, comprising 22,903 Active and 7,456 Inactive groups. The bundled forest was fitted to all retained groups.”
- “The group median used point measurements only.” → Retain as the point-estimate rule.
- “Relative to labels obtained by treating activity values as points, 1,011 Active groups were labelled Inactive and 834 groups were excluded, including 342 with conflicting evidence.” → Retain as the archived label comparison.
- “Table 3 reports the classification results, and Figure 4 compares the classifiers with a majority-class baseline.” → “Table 3 and Figure 4 report repeated scaffold-disjoint results from separately fitted classifiers and compare them with a majority-class baseline. The bundled predictor is a full-data refit.”
- “Pooled labels reflect the reported activity values and the operational threshold.” → “The pooled labels used by the bundled predictor and Table 3 reflect the reported activity values, their qualifiers, and the 10,000 nM threshold.”

**`03_results.md` · Applicability-domain coverage**

- “The prediction service uses the maximum Tanimoto similarity between a compound's Morgan fingerprint and the requested target's training references.” → “The prediction service calculates the maximum Tanimoto similarity between the query's radius-3 Morgan fingerprint and the retained training references for the requested target.”
- “It flags similarity below 0.30 as out of domain, from 0.30 to below 0.50 as borderline, and 0.50 or greater as in domain.” → Retain these thresholds.
- Retain “In-domain coverage across targets ranged from 0.618 to 0.964 in the seed-42 scaffold analysis using labels based on the median of reported numeric values without relation qualifiers.” Add “With qualifier-aware labels, seed-42 in-domain coverage ranged from 460/940 (0.489) for COX-2 to 1,097/1,108 (0.990) for VISFATIN. Each diagnostic used the corresponding target’s training partition as its reference set.”
- “In the independent external evaluation (BindingDB), balanced accuracy did not vary consistently with similarity across targets, and some strata contained few records.” → “In the independent BindingDB evaluation of separate fixed target-specific models, balanced accuracy varied inconsistently with similarity across targets, and some strata contained few records.”
- After the seed-42 diagnostic, add “Both bundled model versions classified the same fraction of BindingDB queries as in domain for each target on the common 309-group panel. Coverage ranged from 0.235 for AChE to 1.000 for VISFATIN, which had six groups. This comparison used the full-data training references and measured fingerprint coverage.”
- “The similarity flags provide a descriptive measure of coverage.” → “The similarity flags describe coverage of the evaluated chemistry by the model's training references.”
- “Estimating prediction reliability would require separate calibration.” → “Estimating reliability for a screened compound requires calibration against measured outcomes.”

**`04_discussion_conclusion.md` · Discussion and Conclusion**

- “In the pooled case study, random forest balanced accuracy on held-out scaffolds was 0.718 ± 0.004 (mean ± sample standard deviation).” → “In the pooled case study, the Table 3 random forests achieved balanced accuracy of 0.718 ± 0.004 (mean ± sample standard deviation) on held-out scaffolds. Each evaluation refitted the forest on the training partition.”
- “To build the pooled labels, censored lower bounds at or above the activity cutoff supported only Inactive, the median used point measurements only, and target–structure groups with conflicting labels were excluded and counted.” → “For both the corrected benchmark and bundled model, censored lower bounds at or above 10,000 nM supported only Inactive, group medians used point measurements, and conflicting target–structure groups were excluded and counted.”
- “AD Predict reports the model’s highest class probability as a confidence score.” → “AD Predict reports the highest estimated class probability from the full-data forest as its confidence score.”
- “Its calibration has not been evaluated.” → “Independent calibration of the full-data AD Predict forest’s maximum class probability has not been evaluated.”
- “The similarity flags describe proximity to training chemistry, and their relationship to prediction error remains uncertain.” → “The similarity flags describe proximity to the requested target's training chemistry. Whether they predict error for the bundled model remains uncertain.”
- “In the pooled Alzheimer’s disease case study, random forest achieved a balanced accuracy of 0.718 ± 0.004 (mean ± sample standard deviation) on repeated scaffold-disjoint splits, compared with 0.500 for the majority-class baseline.” → “In the pooled Alzheimer’s disease case study, separately fitted random forests achieved balanced accuracy of 0.718 ± 0.004 (mean ± sample standard deviation) on repeated scaffold-disjoint splits, compared with 0.500 for the majority-class baseline.”

**`05_declarations.md` · Availability and requirements**

- No existing sentence specifies the served artefact, its training population, confidence or domain. After the release is verified, add after the public-access paragraph “The bundled AD Predict estimator is a full-data refit on the qualifier-aware pooled case-study groups. The reproducibility map identifies its training input, model checksum and evaluation protocol.” Include the new paths and checksums in that map when archived.
- Retain “Anonymous ChEMBL collection streaming and single-compound prediction were verified on both hostnames on 1 December 2026.” The early December 1 test failed. After production release `ac038a8`, anonymous prediction and ChEMBL streaming were verified on both hostnames later that day. Retain the December 1 statement and record the candidate’s release check separately. [Changelog entries 46–47](<../../Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/CHANGELOG_v4.md#L122>)
- Under Additional files, “This map identifies the archives containing the software, benchmark inputs, evaluation scripts and reported outputs.” → “This map identifies the archives containing the software, benchmark inputs, evaluation scripts, reported outputs, and bundled AD Predict model and its training input.” Use this wording when the refit is archived.
