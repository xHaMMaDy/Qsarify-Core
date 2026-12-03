Follow-up to B6_label_field_overload (report: revision/reports/B6_label_field_overload_REPORT.md). An independent cross-check found the issues below. Fix every item exactly, rerun the affected scripts and checks, and update RESULTS.md / PROPOSED_TEXT.md accordingly. Small task: do not start new analyses.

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
## Scope note from the orchestrator

Your structural change worked: the cross-check confirms the requested examples pass, and the order dependence is gone. These four are its residue.

Item 1 is the real one, and it is the same overload one level down. Removing the ambiguous **key** left an ambiguous **value**: a bare `0` or `1` is read as a class during curation and as a numeric response during raw regression loading. Follow the cross-check's own remedy and the rule this series has used throughout: resolve the meaning once from persisted task or schema information, and **where it stays ambiguous, require an explicit `bioactivity_class` or `pIC50` and refuse the record otherwise**. A refusal the user can act on beats a guess nobody can audit. The same applies to item 2: an alias that disagrees with stored evidence is a contradiction, so return an actionable error rather than silently preferring one.

Item 4's file, `backend/experiments/run_benchmark.py`, was missing from the previous allowlist — the orchestrator's omission. It is now yours.

**This is the closing round for the label series.** The cross-check after it is scoped to these four items only; anything else it notices goes under Open issues and becomes a separately queued task, not a FAIL.

Settled and not to be re-derived: pooled 31,193 → 30,359 groups, 22,903 Active, 7,456 Inactive, 1,011 Active-to-Inactive, 834 exclusions. The authors have approved the two curation rules. Run `python -m pytest tests -q` from `backend/`; 298 passed before this task and none may regress.
