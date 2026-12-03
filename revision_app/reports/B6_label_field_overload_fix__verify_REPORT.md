<!-- saved from finalMessage by dispatcher -->

## 1. Summary

Two of the four closing requirements remain incomplete. A contradictory legacy response survives when a saved group contains both a measurement and explicit class evidence. A rejected group can also lose source observations from its exclusion count.  
The worker’s named fixtures passed in both row orders, including bare `0` and `1`, class-only contradictions, malformed class evidence, and offline CSV and JSON reimport.  
I reproduced the reported fixture counts and all three loopback proxy checks. The read-only environment prevented an independent full-suite run and frontend build.

## 2. Files changed

None. The assignment prohibited file edits and the checkout was read-only. This response is the report intended for `revision_app/reports/B6_label_field_overload_fix__verify_REPORT.md`.

## 3. Behaviour before → after

| Endpoint/UI | Before | After, independently observed | Evidence |
|---|---|---|---|
| Study curation, preparation and training | Bare binary aliases could change meaning between curation and raw regression training. | Both `0` and `1` are rejected without explicit evidence. Adding a matching `pIC50` preserves the response through preparation and both training loaders in either row order. | `test_study_binary_alias_needs_stored_evidence_in_either_order` |
| Study regression with agreeing CCO/OCC observations | A representative class alias could replace a regression response. | The fixture produced responses `6.25`, `6.75` and `6.0`, one collapsed group and zero exclusions in both orders. | `test_study_regression_preserves_each_agreeing_finite_response_in_either_order` |
| Stored class and response contradictions | An outer alias could disagree with nested evidence and still count as a conversion. | The reported class-only examples now fail before features. **A mixed group still passes:** an outer `label=8.5` contradicted its only explicit `pIC50`, `6.25`. Both Flask routes returned 200, both training loaders retained `6.25`, and all counted one conversion. | `test_study_rejects_alias_conflicts_with_stored_evidence_before_features` and independent Flask and `_load_training_inputs` probes in both orders |
| Study preparation audit | The malformed class-list fixture reported 2 inputs, 1 exclusion and 1 prepared record. | That fixture now reports **3, 2, 1**. A malformed two-entry measurement list plus one class observation and a valid control reports **2, 1, 1**; the source lists give **4, 3, 1**. Both results held for native and JSON-encoded lists in either row order. | `test_preparation_counts_all_rejected_class_observations_in_either_order` and direct `prepare_workspace_dataset` calls |
| Offline benchmark and ModelBench | Offline class-only reimport could retain a contradictory alias. | The reported CSV and saved JSON fixtures removed accepted aliases and rejected the specified contradictions. ModelBench counted two conversions and returned 400 for explicit Inactive with `label=1`. Offline saved-record reimport also accepted the mixed-group contradiction above and counted one conversion. | Four offline reimport cases, two ModelBench cases and a direct `prepare_benchmark_frame` probe |

## 4. Commands run

- Read `QSARify-Handoff.md`, the newest B6 fix run brief, the implementation and prior verification reports, the two updated experiment documents, and the affected manuscript sections. The application records were under `revision_app/`.
- Ran the requested scoped `git -C . diff` and `git -C . status --porcelain`, repository-wide status, and scoped `git diff --check`. The whitespace check passed. Scoped status showed 13 modified tracked backend files and no untracked backend files.
- `python -B -m pytest -p no:cacheprovider tests -q` from `backend/` stopped before collection because pytest could not create a temporary file. With filesystem-backed test setup replaced by in-memory setup, **310 tests collected, 15 selected pytest cases passed**, and **four offline reimport cases and two ModelBench cases** passed when invoked with in-memory file storage. The worker’s full **310 passed** result remains independently unconfirmed.
- `python -B tests/run_workspace_curation_proxy.py` stopped at temporary-directory creation. Running the same three Node proxy tests against loopback Flask with in-memory sessions, logging and fake Study storage passed **3/3**.
- `pnpm exec tsc --noEmit --incremental false` passed in `frontend/`. In an environment-file-free copy whose tracked frontend files matched the checkout, `pnpm lint --no-cache` passed and `pnpm build` stopped with `EPERM` opening `.next/trace`. Dependencies were already present.
- Summed the five individual target transition tables in `label_reconciliation.json`. They give **31,193 → 30,359** groups, **22,903 Active**, **7,456 Inactive**, **1,011 Active → Inactive**, and **834 exclusions** (`646 + 188`). All match. This check used the archived counts, as requested by the closing brief.

## 5. Checks

VERDICT: FAIL

1. **Stored response validation remains incomplete.** At [activity_curation.py:151](<D:/AI Agents/VS Code/Qsarify.com/backend/services/activity_curation.py:151>), `if class_only_envelope else []` discards nested responses from validation whenever a measurement is present. I created a group through ordinary curation using CCO measured at `<100 nM` and an explicit Active OCC observation at `pIC50=6.25`. The bound supplied no point estimate. Adding outer `label=8.5` to the saved group should therefore raise a `pIC50` conflict. Curation, preparation, raw training, curated-only training and offline reimport all accepted it. Validate the alias against applicable stored responses in mixed groups before removing it or counting a conversion. Add this fixture in both orders.
2. **Rejected measurement lists are still counted as one observation.** At [activity_curation.py:311](<D:/AI Agents/VS Code/Qsarify.com/backend/services/activity_curation.py:311>), `input_observations += 1` runs when a measurement list contains an invalid member. The code exits before counting the list or its accompanying class evidence. My CCO fixture contained `activity_measurements=[{"standard_value":100,"standard_relation":"="},null]` and one explicit Active class observation. With one valid Inactive CCN control, preparation counted one exclusion. Count the entries in both parseable source lists before validating their members. The expected result is four input observations, three exclusions and one prepared CCN.

**Staging checks for the orchestrator after correction**

1. In a disposable signed-in Study, save each fixture under one target through `POST /api/target-intelligence/workspaces/{workspaceId}/datasets`. Save a second version with the records reversed. Use the returned dataset ID for `POST .../datasets/{datasetId}/curate` and `/prepare`.
2. For Active CCO at `6.75` with `label=1`, Active OCC at `6.25`, and CCN at `6.0`, expect one curation conversion. Prepare with `{"task_type":"regression"}` and verify one response at each value, one collapsed group and zero exclusions. Separately submit bare `CCO,label=0` and `CCO,label=1` with the CCN control. Each should return 400 at curation and name the explicit fields. Repeat with matching explicit `pIC50` values and verify both responses survive preparation.
3. Submit the mixed CCO group from finding 1 with the CCN control. Expect 400 naming `pIC50`. Replay it locally through both training storage paths and offline saved JSON reimport, which should also reject it. Submit the malformed group from finding 2 separately. Expect four source observations and three exclusions at curation. Public `/prepare` receives the retained CCN and should report one prepared record and zero further exclusions.
4. Upload and process a ModelBench CSV with header `smiles,bioactivity_class,label` and rows `CCO,,1`, `CCN,,0`, `CCC,Active,`. Expect two conversions. Change CCO to `CCO,Inactive,1` and expect 400 on upload. Repeat in reverse order. Remove the synthetic Study and upload data.

## 6. Open issues

- The shared diff cannot establish authorship of every hunk. The fix report lists only allowed paths. The preceding B6 report already attributes the out-of-scope changes in `backend/app.py` and `backend/services/workspace_training.py` to that earlier task. Queue and report changes were also present. No frontend or deployment diff appeared.
- The full backend run, completed frontend build and hosted behavior remain unverified by this review. All endpoint probes used local Flask or loopback.

## 7. Manuscript impact

- **Target Modeling Workspace**, `02_implementation_methods.md`. After “Collection and training can run as background jobs with saved progress and retry and cancellation controls,” add after correction and staging verification: “Study curation, preparation and training interpret legacy binary values using stored class or response evidence. Ambiguous values and aliases that contradict the applicable evidence are rejected. The same checks apply when training reads raw observations or stored curated groups.” The mixed-group result prevents making the full claim today.
- **Bioactivity Collection and Chemical Curation**, `02_implementation_methods.md`. After the counting fix, replace “The workspace preserves raw records and stores curated versions with exclusion summaries” with “The workspace preserves raw observations and records how many source observations curation excludes. Preparation reports further exclusions among the records it receives. For a rejected group, it counts the entries in each parseable measurement and class-evidence list.”
- **ModelBench and Machine Learning Methods**, `02_implementation_methods.md`. Replace the sentence beginning “ModelBench previews and validates uploaded CSV or Excel tables with required columns” with “ModelBench accepts tables containing SMILES and either activity measurements or Active/Inactive classes. For class-labelled CSV input, ModelBench and the offline benchmark convert supported binary aliases, report the conversion count and reject disagreement with an explicit class.” After fixing mixed-group validation, add “Offline reimport of saved Study records checks aliases against stored evidence before separating measured and class-only observations.”
- **ModelBench benchmark and Alzheimer’s disease case study**, `03_results.md`. The worker’s report identifies a stale sentence here. The live manuscript already states “Curation retained 30,359 target–compound groups for modelling, comprising 22,903 Active and 7,456 Inactive groups” and reports the 1,011 transitions and 834 exclusions. No numerical edit is owed.