# B8_refit_served_model: refit the served AD Predict model on the corrected labels

## Why this task exists

The label-integrity series (B1 through B6, committed) established that censored ChEMBL measurements were read as numbers, so a measurement recorded as `> 10000 nM` passed the `<= 10000 nM` active rule. 1,011 target–compound groups were labelled Active that should not have been, and 834 groups were excluded once conflicting and inconclusive evidence was handled.

The model the hosted AD Predict route serves predates all of that. `backend/Model/final_tuned_model.metadata.json` records `feature_metadata.row_count = 31193`, `data_audit.invalid_activity_rows = 55` and `data_audit.input_rows = 42374`: the pre-correction audit. So the deployed predictor is fitted on data that includes the mislabelled groups, while the manuscript now reports corrected labels. The authors asked for the refit.

## What to do

1. **Establish the corrected training input.** `backend/experiments/b1-activity-qualifiers/` holds the corrected reconciliation and its archived runs. Note that `pooled_with_relations.csv` there is the *raw* benchmark input whose `bioactivity_class` and `pIC50` columns are deliberately legacy, retained for reconciliation; `RESULTS.md` says a training-ready export has one row per retained group with recomputed classes. Produce or locate the training-ready export under `backend/experiments/b8-refit/`, built by the committed curation code, and record its SHA-256. Do not hand-edit a dataset.
2. **Refit with the existing builder.** Use `backend/experiments/build_builtin_ad_model.py` with `--input` pointing at the corrected export. Keep the current defaults (`--seed 42`, `--n-estimators 200`) and the saved activity cutoff unless the metadata of the current artefact shows otherwise; if you must change any parameter, say which and why. Write the new artefact and metadata under `backend/experiments/b8-refit/`, **not** over `backend/Model/`.
3. **Compare old and new side by side.** Report a table with: training rows, class counts, the five target names and their per-target counts, the feature count, the library versions, and the input SHA-256, for the current served artefact and the refit. Confirm the feature contract is unchanged, so `backend.app.smiles_to_features` still matches: the feature count, the descriptor order and the one-hot target categories must line up, or the refit cannot be served.
4. **Measure the refit the same way the paper does.** Run the repeated scaffold-disjoint protocol over the corrected data with seeds 13, 42 and 77 and report the metrics beside the corrected Table 3 values (`backend/experiments/b1-activity-qualifiers/benchmark-repeated-scaffold/repeated_summary.json`). The served artefact is a full-data refit rather than a split model, so these numbers characterise the pipeline, not the artefact itself: say that plainly rather than presenting them as the deployed model's accuracy.
5. **Check behaviour on known inputs.** Run the application's existing example predictions against both artefacts and report class, probability and the applicability-domain flag for each. Where a prediction changes, say so. A changed prediction is expected and is not a failure; hiding one is.
6. **Applicability domain.** The domain flag uses maximum Tanimoto similarity to the target's training references. The reference set changes with the labels, so report the in-domain coverage per target for both artefacts.
7. **Do not deploy, and do not replace the served artefact.** No push, no release, no write to `backend/Model/`, no call to any deployment script, no request to staging or production. The orchestrator handles the release after review.

## Constraints

- Edit only: `backend/experiments/b8-refit/` (create it), `backend/experiments/build_builtin_ad_model.py` **only if a defect blocks the refit** (and then say exactly what you changed and why), `backend/tests/`, and your report.
- Do not touch `backend/Model/`, `backend/app.py`, `backend/services/`, `frontend/` or anything under `Paper/`.
- Do not change the two approved curation rules: a censored measurement at or above the cutoff supports only an Inactive label; a group whose evidence disagrees is excluded with the conflict counted.
- Run `python -m pytest tests -q` from `backend/`. 310 passed before this task; none may regress.
- Settled and not to be re-derived: pooled 31,193 → 30,359 groups, 22,903 Active, 7,456 Inactive, 1,011 Active-to-Inactive, 834 exclusions of which 342 are conflicting-evidence groups.
- Report every number as it comes out. If the refit is worse on any measure, that is the finding and it goes in the report.

## Report

The usual contract sections, plus:

- the old-versus-new comparison table from step 3;
- the metric table from step 4, with the "characterises the pipeline, not the artefact" caveat stated;
- the example-prediction comparison from step 5, naming every changed prediction;
- the per-target in-domain coverage from step 6;
- **Manuscript impact**: every sentence in `manuscript/02_implementation_methods.md`, `03_results.md`, `04_discussion_conclusion.md` and `05_declarations.md` that describes the served model, its training population, its confidence score or its domain flags, quoted, with proposed replacement wording. Include whether the in-domain coverage range stated in the Results (0.618 to 0.964 in the seed-42 diagnostics) still holds, and say which label policy that range belongs to.
