<!-- saved from finalMessage by dispatcher -->

## 1. Summary

**B6 needs a follow-up before release.** The two fixtures in the brief passed in both input orders, but a bare binary `label` can still change the regression training set depending on whether raw or curated records are loaded.  
Stored records can also carry a legacy alias that contradicts nested evidence and still pass validation.  
An independent recount of all 42,374 pooled source rows matched every reported group count and label transition.

## 2. Files changed

None. The checkout is read-only and the task expressly prohibited edits. This response is the verification report. `revision_app/reports/B6_label_field_overload__verify_REPORT.md` was not written.

## 3. Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| Study regression, agreeing CCO/OCC observations | The B5 verification report recorded a curated-only result of `[1.0, 1.0, 6.0]`. | Raw and curated-only training both produced `[6.25, 6.75, 6.0]` in both orders. Preparation counted 3 observations, 3 responses, 1 collapsed group and 0 exclusions. | Flask curation and preparation tests, plus independent `_load_training_inputs` and `_features` calls |
| Study classification, explicit Inactive with `label=1` | The old loader could overwrite Inactive. | The flat record was rejected before features in both orders and both storage paths. The Flask routes returned 400. | `test_study_classification_rejects_conflicting_legacy_alias_in_either_order` |
| ModelBench upload and processing | Upload validation required a measurement or explicit class column and did not check a contradictory alias. | The mixed CSV fixture recorded 2 conversions and produced 2 Active and 1 Inactive. Changing CCO’s explicit class to Inactive returned 400 in both orders. | Worker’s two ModelBench test cases rerun with in-memory CSV storage |
| Study regression, bare `CCO,label=1` plus `CCN,pIC50=6` | B6 was intended to give a legacy value one meaning at ingestion. | Raw training used both 1.0 and 6.0. After task-neutral curation, preparation and curated-only training used only 6.0. Reversing the rows reproduced the loss. | Independent `curate_dataset` → `prepare_workspace_dataset` and stored-loader probes |
| Stored curated records with nested evidence | B6 was intended to reject contradictory aliases. | An outer `label=1` with nested Inactive evidence trained CCO as Inactive. An outer `label=8.5` with explicit `pIC50=6.25` on a class-only group trained at 6.25. Both counted one alias conversion. | Independent curation and training probes in both orders |
| Offline saved-dataset reimport | The benchmark accepted explicit class fields directly. | It still retained CCO as Inactive **with `label=1` present on the output record**. | `prepare_benchmark_frame` with CCO and an unrelated Active CCN, in both orders |

## 4. Commands run

- Read the handoff, newest B6 run brief, worker report, B5 verification report and relevant manuscript sections. The application queue is under `revision_app/`.
- Ran the requested scoped `git diff` and `git status --porcelain`, repository-wide status, `git diff --check`, and a backend bare-key search. The whitespace check passed. The only direct QSAR service read of the bare key is the ingress `pop`. The offline benchmark can still copy the key without explicitly reading it.
- `python -B -m pytest -p no:cacheprovider tests -q` stopped before collection because the sandbox had no writable temporary directory. With in-memory Flask sessions and logging, **40 selected tests passed**. Both ModelBench cases also passed when invoked with in-memory CSV storage. The reported **298-test** total remains independently unconfirmed.
- `python -B tests/run_workspace_curation_proxy.py` stopped at temporary-directory creation. Running its three Node tests against loopback Flask with in-memory sessions and fake storage produced **3/3 passes**.
- `pnpm lint --no-cache` passed in an environment-file-free copy whose tracked frontend files matched the checkout. `pnpm build` stopped with `EPERM` opening `.next/trace`. Dependencies were present.
- Recounted `pooled_with_relations.csv` with RDKit 2026.03.1, grouping by target and curated canonical SMILES. Its SHA-256 matched the archive. The count was **31,193 → 30,359 groups**, comprising **22,903 Active and 7,456 Inactive** after curation. **1,011** changed from Active to Inactive. **834** were excluded, comprising **646 formerly Active and 188 formerly Inactive**. No model evaluation was rerun.

## 5. Checks

VERDICT: FAIL

The requested examples pass. The following counterexamples prevent signing off on consistent ingestion and accurate exclusion reporting.

1. **Give bare binary values a consistent interpretation.** In `backend/services/activity_curation.py:146`, `task_type != "regression"` makes the same stored value a class during curation and a numeric response during raw regression loading. Resolve its meaning once using persisted task or schema information. Where the meaning is ambiguous, require an explicit `bioactivity_class` or `pIC50`. Add both-order tests that compare preparation, raw training and curated-only training for both 0 and 1.
2. **Validate aliases against stored evidence.** In `backend/services/activity_curation.py:140`, the class check consults only the outer `bioactivity_class`. At line 161, the class-only numeric fallback runs only when `explicit_response is None`, allowing a disagreement with an existing response to pass. Compare the alias with the applicable explicit evidence before removing it or incrementing the conversion count. Both contradictory stored examples in section 3 should return an actionable error before features.
3. **Count all observations in a rejected group.** In `backend/services/activity_curation.py:304`, `len(measurements) or 1` undercounts a malformed class-evidence list. With two nested class observations, one invalid, and one unrelated valid CCN, preparation reported **2 inputs, 1 exclusion, 1 prepared** in both orders. The correct counts are **3, 2, 1**. Count the entries in a parseable list before validating its members.
4. **Apply the same validation at offline reimport.** `backend/experiments/run_benchmark.py:147` passes the original class-only frame to `prepare_labelled_benchmark_frame`. Normalize the source rows before splitting measured and class-only inputs, construct the frame from those normalized rows, and carry the conversion count into its audit. This file is outside B6’s edit allowlist and needs a separately scoped fix.

**Staging checks for the orchestrator after correction**

1. In a disposable signed-in Study, save the regression fixture from section 3 under one target. Repeat with all rows reversed. POST each dataset’s `/curate`, then `/prepare` with `task_type=regression`. Expect one conversion during curation, response counts of one each at 6.25, 6.75 and 6.0, one collapsed group and zero exclusions.
2. Repeat with bare `label=0` and `label=1` alongside the CCN control. Verify that the chosen interpretation or validation error agrees across preparation and training. Replay the same records through the local curated-only loader, since the public dataset-save route requires raw records. Submit the flat and nested contradictions separately and verify rejection before features.
3. Upload `smiles,bioactivity_class,label` with rows `CCO,,1`, `CCN,,0`, `CCC,Active,` to ModelBench. Process the file, verify two conversions, then change CCO to `Inactive` and verify HTTP 400. Repeat in reverse order. Remove the synthetic Study and its test data.

## 6. Open issues

The scoped status showed 13 modified backend files, all within the original allowlist. `test_activity_curation.py` and `test_workspace_collection_jobs.py` also contain changes in the shared diff. Earlier B5 reports describe work on those paths. The uncommitted worktree cannot establish authorship of every hunk. No frontend, deployment or `target_intelligence.py` diff appeared.

The full backend suite, completed frontend build and hosted checks remain outstanding. One distinction matters for interpreting staging results: on the conflict fixture, curation counted **3** exclusions, direct preparation from raw rows counted **3**, and preparation from the already curated records counted **0**. The public preparation route receives the curated records. Its count applies to that stage.

## 7. Manuscript impact

- **ModelBench and Machine Learning Methods**, `02_implementation_methods.md`, currently says uploads require `smiles` and `bioactivity_class`. After staging verification, replace that sentence with “ModelBench accepts tables containing SMILES and either activity measurements or Active/Inactive classes. For class-labelled uploads, it converts supported legacy aliases, records the conversion count and rejects disagreement with an explicit class.” Verify Excel on staging before naming it as a supported hosted format.
- **Target Modeling Workspace**, after “Collection and training can run as background jobs with saved progress and retry and cancellation controls.” After fixes 1 and 2, add “Classification uses `bioactivity_class`, and regression uses finite `pIC50` responses. Training uses raw observations when available and otherwise reads stored curated evidence. Both paths apply the same legacy-field validation.”
- **Bioactivity Collection and Chemical Curation**, replace “The workspace preserves raw records and stores curated versions with exclusion summaries.” After fix 3, use “The workspace preserves raw observations and stores curated measurements and explicit class evidence. Curation reports excluded source observations and collapsed groups separately. Preparation reports further exclusions among the records it receives.”
- **ModelBench benchmark and Alzheimer’s disease case study**, `03_results.md`, still reports 31,193 modelling records. The independently reproduced replacement is “Qualifier-aware aggregation retained 30,359 target–compound groups, comprising 22,903 Active and 7,456 Inactive groups.” This is an existing manuscript correction supported by the recount.