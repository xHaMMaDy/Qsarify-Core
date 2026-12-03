Follow-up to B8_refit_served_model (report: revision/reports/B8_refit_served_model_REPORT.md). An independent cross-check found the issues below. Fix every item exactly, rerun the affected scripts and checks, and update RESULTS.md / PROPOSED_TEXT.md accordingly. Small task: do not start new analyses.

VERDICT: PASS WITH FIXES

**Numerical results.** The corrected export SHA-256 was `6fad2c3b1dceab7a0a78a273565ab25bb3989bd9bf3bb952065f30976a9de3df`. The candidate binary SHA-256 was `3b925f18a790b3cda8b7ea5c491f82a9c10f70cb80385e86a714a87bde7e7890`. Both matched the sidecar and report. The export contained 26,715 groups with point estimates and 3,644 supported only by bounds. Both binaries had 2,058 inputs in Flask’s expected order, 200 trees and estimator seed 42.

All eight forest metric means and sample standard deviations matched the individual seed results. The 100-tree replay matched corrected Table 3 exactly. Balanced accuracy was **0.7178 ± 0.0037** for 100 trees and **0.7194 ± 0.0035** for 200 trees. The held-out sets contained 5,827, 5,879 and 5,968 groups, with zero scaffold overlap in each split. These scores characterize separately fitted split models. The full-data candidate’s predictive accuracy remains unmeasured.

**Required fixes before promotion**

| File | Current text or check | Correction |
|---|---|---|
| `backend/tests/test_qsarify_contracts.py`, `test_builtin_model_metadata_matches_prediction_contract` | Five assertions require `42374`, `31193`, `31193`, `55`, `11006` for every bundled model. | Select expected values by the verified training-input SHA-256. Keep that tuple for the legacy input. For the corrected input, require `30359`, `30359`, `30359`, `0`, `8803` for input rows, feature rows, reference fingerprints, invalid activity rows and collapsed duplicate rows, respectively. Fail on an unknown digest and exercise both available fixtures. [Failing assertion](<D:/AI Agents/VS Code/Qsarify.com/backend/tests/test_qsarify_contracts.py:790>) |
| `revision_app/reports/B8_refit_served_model_REPORT.md`, Summary and Commands run | “All 310 backend tests passed.” The documented replay uses `--seeds 42,77`. | Qualify the test result as “The worker’s 310-test run used the legacy bundled fixture.” Record the corrected-fixture result after the test fix. Give `--seeds 13,42,77` as the clean reproduction command. The existing two-seed command describes the resumed run and produces a two-seed summary when run on its own. |
| Same report, Checks, staging step 2 | “confirm the UI renders class, confidence and domain status” | Use “Confirm class and confidence in the UI. Inspect the `/api/predict` response for domain status, maximum similarity, reference scope and reference target.” The All Targets table renders Target, Prediction and Confidence. [Results table](<D:/AI Agents/VS Code/Qsarify.com/frontend/app/ADPredictModel/page.tsx:590>) |
| Same report, artefact comparison, `joblib` row | “Version absent from sidecar” for legacy and “1.5.3” for the candidate | Use “Version absent from sidecar” for both. Add “Both binaries loaded with joblib 1.5.3 in the verification environment.” |
| Same report, Open issues and Manuscript impact for `05_declarations.md` | Proposes replacing the December 1 anonymous-access verification date with `[verified date]` because the early review recorded 401s. | Use “The early December 1 test failed. After production release `ac038a8`, anonymous prediction and ChEMBL streaming were verified on both hostnames later that day. Retain the December 1 statement and record the candidate’s release check separately.” [Production record, entries 46–47](<D:/AI Agents/VS Code/Qsarify.com/Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/CHANGELOG_v4.md:122>) |

**Staging verification for the orchestrator**

1. In a writable release checkout, place the reviewed binary and sidecar under `backend/Model/`, update the sidecar’s `model.path`, and verify the binary against the full candidate digest above. Run the corrected bundled-model test, then `python -m pytest tests -q` from `backend/` and the standard frontend production build.
2. Release the two model files to the **web staging Space** through the project release script. Confirm the startup log contains `Model file loaded successfully`.
3. Open `/ADPredictModel` signed out. Select **All Targets** for each of the seven examples. Require HTTP 200 and five targets per response. Compare class, confidence, domain status, maximum similarity, reference scope and reference target with `artifact_comparison.json` under `examples.refit`, using absolute tolerance `1e-8` for numeric fields. Check the visible class and confidence separately.
4. In Batch Prediction, submit the archived Donepezil SMILES for AChE. Expect **Active**, confidence **0.745**, and `IN_DOMAIN` in the response. After promotion, repeat the anonymous prediction check on `qsarify.com` and `www.qsarify.com`.

## 6. Open issues

The candidate-specific contract failure is reproducible and needs a follow-up before release. Full-suite and standard build results for the release checkout remain outstanding. The candidate pickle is present locally but ignored by Git, so the release package must explicitly include the digest-verified binary. Hosted behavior was outside this review.

## 7. Manuscript impact

| Manuscript section | Current sentence or omission | Proposed wording |
|---|---|---|
| `02_implementation_methods.md`, **AD Predict and Model Playground** | The paragraph beginning “AD Predict supports MAO-B (P27338)…” identifies the targets but omits the fitted population. | After verified promotion, add “The bundled 200-tree random forest was fitted with seed 42 to all 30,359 target–compound groups retained at the 10,000 nM cutoff, comprising 22,903 Active and 7,456 Inactive groups.” |
| `03_results.md`, **Applicability-domain coverage** | “In-domain coverage across targets ranged from 0.618 to 0.964 in the seed-42 scaffold analysis using labels based on the median of reported numeric values without relation qualifiers.” | Retain that historical sentence and add “With qualifier-aware labels, seed-42 in-domain coverage ranged from 460/940 (0.489) for COX-2 to 1,097/1,108 (0.990) for VISFATIN. Each diagnostic used the corresponding target’s training partition as its reference set.” |
| `04_discussion_conclusion.md`, **Discussion** | “Its calibration has not been evaluated.” The antecedent becomes ambiguous beside the split-model diagnostics. | “Independent calibration of the full-data AD Predict forest’s maximum class probability has not been evaluated.” Keep the Table 3 balanced accuracy attributed to the scaffold-split forests. |
| `05_declarations.md`, **Availability and requirements** | “Anonymous ChEMBL collection streaming and single-compound prediction were verified on both hostnames on 1 December 2026.” | Retain this sentence. The later December 1 production record supports it. Once the refit is released and archived, add its training-input and model checksums to the reproducibility map. |
## Orchestrator notes on scope

- The release-blocking item is the first one: `backend/tests/test_qsarify_contracts.py::test_builtin_model_metadata_matches_prediction_contract` hard-codes the legacy counts, so it passes with the served artefact and fails with the candidate. Key the expected tuple on the verified training-input SHA-256, exercise both fixtures, and fail on an unknown digest. Do this first and report the test output.
- The report corrections (the 310-test qualification, the `--seeds 13,42,77` command, the staging UI step, the `joblib` row) are edits to `revision_app/reports/B8_refit_served_model_REPORT.md`. Make them there.
- **Out of scope for you:** the `05_declarations.md` wording about the 1 December production verification. That is a manuscript file and belongs to the paper queue. Do not touch anything under `Paper/`. Leave the cross-check's proposed wording in your report so the orchestrator can carry it over.
- Do not deploy, do not write to `backend/Model/`, do not call any release script, staging or production. The candidate stays under `backend/experiments/b8-refit/`.
- Run `python -m pytest tests -q` from `backend/` and report the count. 310 passed before B8; the fixed contract test must pass against both fixtures.
