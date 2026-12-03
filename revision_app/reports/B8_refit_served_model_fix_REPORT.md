## 1. Summary

The bundled AD Predict contract now selects its expected counts by verified training-input SHA-256 and rejects unknown digests.  
Both model fixtures passed the contract, and the full backend suite passed 311 tests.  
The B8 report now gives the clean three-seed replay command and the corrected staging and manuscript guidance.  
The local Flask artefact check passed for both binaries. Candidate release verification remains with the orchestrator.

## 2. Files changed

- `backend/tests/test_qsarify_contracts.py` parameterizes the bundled contract across both model fixtures and validates the model checksum, input digest and digest-specific counts.
- `revision_app/reports/B8_refit_served_model_REPORT.md` corrects the test history, replay command, joblib evidence, staging instructions and December 1 verification record.
- `backend/experiments/b8-refit/RESULTS.md` records the checksums, local contract results, split-model scores and release checks.
- `backend/experiments/b8-refit/PROPOSED_TEXT.md` records the manuscript wording for the paper queue.
- `revision_app/reports/B8_refit_served_model_fix_REPORT.md` records this follow-up.

## 3. Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| Bundled model metadata contract for `POST /api/predict` | Every binary had to match legacy counts of 42,374 / 31,193 / 31,193 / 55 / 11,006. | The legacy digest requires those counts. The corrected digest requires 30,359 / 30,359 / 30,359 / 0 / 8,803. An unknown digest fails. Counts are input rows, feature rows, reference fingerprints, invalid activity rows and collapsed duplicate rows, in that order. | Both parameterized pytest cases passed. A synthetic unknown digest raised the expected assertion. |
| `/ADPredictModel` All Targets release check | The report called for checking domain status in the results table. | Confirm class and confidence in the UI. Inspect the `/api/predict` response for domain status, maximum similarity, reference scope and reference target. | `frontend/app/ADPredictModel/page.tsx` renders Target, Prediction and Confidence. The Flask verifier exercised both models locally. |

## 4. Commands run

- From `backend/`, `python -B -m pytest tests/test_qsarify_contracts.py::test_builtin_model_metadata_matches_prediction_contract -v -p no:cacheprovider` returned **2 passed in 5.69s**. Both `[bundled]` and `[refit-candidate]` passed.
- From `backend/`, `python -m pytest tests -q -o cache_dir=experiments/b8-refit/.pytest_cache` returned **311 passed, 3 warnings in 24.50s**. All three warnings were logistic-regression convergence warnings. Both pytest runs set `PYTHON_DOTENV_DISABLED=1` and `JOBLIB_MULTIPROCESSING=0`.
- A Python check called the contract with a temporary sidecar containing a zero-filled training-input digest and confirmed the explicit assertion.
- `backend/.venv/Scripts/python.exe backend/experiments/b8-refit/export_corrected.py` regenerated the exact corrected export SHA-256 `6fad2c3b1dceab7a0a78a273565ab25bb3989bd9bf3bb952065f30976a9de3df`.
- `backend/.venv/Scripts/python.exe backend/experiments/b8-refit/benchmark_corrected.py --input backend/experiments/b8-refit/corrected_training.csv --output backend/experiments/b8-refit/.next/b8-fix-replay --one-hot-column target_name --seeds 13,42,77 --models RandomForestClassifier` passed. All three per-seed results matched the archive byte for byte. The aggregate summaries matched after excluding run timestamps.
- `backend/.venv/Scripts/python.exe backend/experiments/b8-refit/verify_artifacts.py` passed. `Get-FileHash -Algorithm SHA256` matched both training-input digests and the candidate binary. Both binaries loaded with joblib 1.5.3, and the version is absent from both sidecars.
- In isolated frontend copies that excluded environment files and reused the installed dependencies, `pnpm lint` passed. The standard `pnpm build` compiled and then stopped with `spawn EPERM` during lint and type checks. A retry with Next.js worker threads and JSON serialization for page export completed compilation, lint, type checks and page generation and exited 0. Windows denied the standalone `node_modules` symlink. The frozen install was unnecessary because `frontend/node_modules` exists.

## 5. Checks

Locally verified both digest-specific contracts and the Flask artefact comparison. The corrected export contains 26,715 groups with point estimates and 3,644 supported only by bounds. The replay reproduced balanced accuracy of 0.7178 ± 0.0037 for 100 trees and 0.7194 ± 0.0035 for 200 trees. The three held-out sets contained 5,827, 5,879 and 5,968 groups, with zero scaffold overlap in each split. The archived 100-tree results and split metadata match corrected Table 3.

1. In the writable release checkout, put the reviewed candidate binary and sidecar in `backend/Model/` and set the sidecar’s `model.path` to `backend/Model/final_tuned_model.pkl`. Verify the binary SHA-256 is `3b925f18a790b3cda8b7ea5c491f82a9c10f70cb80385e86a714a87bde7e7890`. From `backend/`, run `python -m pytest tests/test_qsarify_contracts.py::test_builtin_model_metadata_matches_prediction_contract[bundled] -q` and `python -m pytest tests -q`. Run the standard `pnpm build` from `frontend/`.
2. From the release checkout root, release the two files to the web staging Space with `python deploy/huggingface/release_space.py --target staging --path backend/Model/final_tuned_model.pkl --path backend/Model/final_tuned_model.metadata.json --apply`. Confirm the startup log contains `Model file loaded successfully`.
3. Open `/ADPredictModel` signed out. Use **All Targets** for all seven examples and require HTTP 200 with five targets per response. Confirm class and confidence in the UI. Inspect the `/api/predict` response for domain status, maximum similarity, reference scope and reference target. Compare all six fields with `artifact_comparison.json` under `examples.refit`, using absolute tolerance `1e-8` for confidence and similarity.
4. Submit the archived Donepezil SMILES in Batch Prediction for AChE. Expect **Active**, confidence **0.745**, and `IN_DOMAIN` in the response. After promotion, repeat the signed-out prediction checks on `qsarify.com` and `www.qsarify.com`.

## 6. Open issues

- The release checkout still needs its standard build, candidate-in-place suite and hosted checks. Git ignores the candidate pickle, so the release package must explicitly include the digest-verified binary.
- The sandbox blocked cleanup of the isolated build copy under the ignored `backend/experiments/b8-refit/.next/` directory.
- Predictive accuracy and independent calibration of the full-data candidate remain unmeasured. The reported balanced accuracy describes the separately fitted scaffold-split forests.
- The early December 1 test failed. After production release `ac038a8`, anonymous prediction and ChEMBL streaming were verified on both hostnames later that day. Retain the December 1 statement and record the candidate’s release check separately. [Changelog entries 46–47](<../../Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/CHANGELOG_v4.md#L122>)

## 7. Manuscript impact

The digest-specific assertions, test counts, replay command and joblib verification are release evidence. The manuscript-facing changes concern the fitted population, split-model results and release record.

| Manuscript section | Current sentence or omission | Proposed wording |
|---|---|---|
| `02_implementation_methods.md`, **AD Predict and Model Playground** | “AD Predict supports MAO-B (P27338)…” lists the targets and omits the fitted population. | After verified promotion, add “The bundled 200-tree random forest was fitted with seed 42 to all 30,359 target–compound groups retained at the 10,000 nM cutoff, comprising 22,903 Active and 7,456 Inactive groups.” |
| `03_results.md`, **Applicability-domain coverage** | “In-domain coverage across targets ranged from 0.618 to 0.964 in the seed-42 scaffold analysis using labels based on the median of reported numeric values without relation qualifiers.” | Retain this historical sentence and add “With qualifier-aware labels, seed-42 in-domain coverage ranged from 460/940 (0.489) for COX-2 to 1,097/1,108 (0.990) for VISFATIN. Each diagnostic used the corresponding target’s training partition as its reference set.” |
| `04_discussion_conclusion.md`, **Discussion** | “Its calibration has not been evaluated.” The sentence leaves the estimator implicit. | “Independent calibration of the full-data AD Predict forest’s maximum class probability has not been evaluated.” Attribute the Table 3 balanced accuracy to the separately fitted scaffold-split forests. |
| `05_declarations.md`, **Availability and requirements** | “Anonymous ChEMBL collection streaming and single-compound prediction were verified on both hostnames on 1 December 2026.” | Retain this sentence. Once the refit is released and archived, add its training-input and model checksums to the reproducibility map and record the candidate’s release check separately. |
