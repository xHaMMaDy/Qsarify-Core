<!-- saved from finalMessage by dispatcher -->

## Summary

**B3 was marked `done`, but the worker stopped before implementation because B1 had not been committed.**  
I reproduced the ranking defect locally. Reversing the order in which two enrichment results were consumed reversed their ranks, although both candidates scored 27.0.  
The archived benchmark values and the BACE1 example match the source data. The worker supplied no new metric table, regression tests, or implementation to verify.

## Files changed

- `revision_app/reports/B3_deterministic_ranking_REPORT.md` is the worker’s dependency report. The scoped Git diff and status showed no B3 implementation changes or untracked deliverables.
- This verification changed no files. The requested `revision_app/reports/B3_deterministic_ranking__verify_REPORT.md` was not written because the final task instruction prohibited file edits and the workspace is read-only. This response is the verification report.

## Behaviour before → after

| Endpoint/UI | Before | After B3 | Evidence |
|---|---|---|---|
| Target Intelligence search, equal numeric composites | Rank follows enrichment completion order. | Reproduced. `P12345, Q12345` became `Q12345, P12345` when completion order was reversed. | Offline execution of `run_target_intelligence_search` with identical candidates and stubbed retrieval. Both scores were 27.0 in both runs. |
| Target Intelligence search, null composites | Numeric composites come first. Null composites sort by UniProt accession. | Same sort key in the working tree. | `backend/services/target_intelligence.py:584` and empty scoped diff. |
| Candidate card and stored report | The card labels `literature_hits` as “Direct literature records.” The report has an evidence list and a hit count, with no explicit unique-source count. | The frozen BACE1 example still has **3 distinct source IDs and 6 hits**. The card renders the hit field under the records label. | `frontend/app/TargetIntelligence/page.tsx:968`, `_score_candidate`, and frozen-source case `TI-STARTER-001`. |
| Stored benchmark outputs | Both archived runs have published metrics. | No B3 output exists for either run. | Scoped Git status and inspection of `docs/target-intelligence/` and the requested experiment path. |

The following is an **independent offline recalculation**. Each cell shows archived order → descending composite with ascending UniProt accession for ties. The latter is a candidate rule evaluated on the same stored lists, not a result produced by the application.

| Archived run | P@1 | R@10 | NDCG@10 | Accession-set F1 |
|---|---:|---:|---:|---:|
| Live-source, 20 cases | 0.350000 → 0.350000 | 0.145833 → 0.145833 | 0.184829 → **0.187902** | 0.077801 → 0.077801 |
| Frozen-source, 20 cases | 0.900000 → 0.900000 | 0.820833 → 0.820833 | 0.805901 → **0.807184** | 0.467649 → 0.467649 |

All four archived metrics matched their saved JSON values to eight decimal places. I also reproduced the brief’s **17/20** frozen-source reports with numeric ties and its NDCG@10 range of **0.794805–0.807184** when reference matches were placed last or first within ties. The worker’s report contains no “after” values to compare.

## Commands run

- Read `QSARify-Handoff.md`, the dispatched B3 brief, and the worker report under `revision_app/`. Ran `git -C . diff -- <B3 paths>` and `git status --porcelain -- <B3 paths>`. Both returned no entries. Repository-wide status showed concurrent changes, including the untracked B1 service. `git log HEAD -- backend/services/activity_curation.py` returned no commit.
- Ran two read-only `python -B` checks. One exercised the real ranking function with opposite completion orders. The other evaluated both archived report sets against `benchmark_cases.v1-frozen-gold.csv` in stored order and after sorting ties in memory.
- Ran `python -B -m pytest --capture=sys --noconftest -p no:cacheprovider -q backend/tests/test_target_intelligence_evaluation.py backend/tests/test_target_intelligence_benchmark.py::test_benchmark_evaluator_normalizes_bare_pubmed_ids` with `PYTHONPATH=backend` and plugin autoload disabled. **5 passed.** These tests cover evaluation functions. The requested ranking regression test file is absent.
- The worker listed no executed tests to rerun. I did not run the full backend suite, `pnpm build`, or `pnpm lint`. The backend test harness creates runtime directories, and a Next.js build writes output. `frontend/package.json` defines both frontend commands, and `frontend/node_modules` exists. Frontend build and lint status remain unverified.

## Checks

VERDICT: FAIL

The implementation fails the primary acceptance test on identical inputs. The worker accurately reported the prerequisite blocker. The queue’s `done` state is the discrepancy. The required total ordering, completion-order-independent collection, two regression tests, separate stored and displayed counts, and benchmark outputs are outstanding. I found no B3 code change or content deletion. The shared working tree alone cannot establish authorship of unrelated changes.

After implementation, the orchestrator can verify the affected paths as follows:

1. In the staging build environment, run the ranking regression tests with upstream retrieval stubbed. Supply the same candidates twice, including two equal numeric scores and two null composites. Force opposite enrichment completion orders. Assert identical accession sequences and ranks, numeric scores first, documented tie order, and identical candidate membership and scores.
2. Open `/TargetIntelligence` anonymously on staging. Intercept `POST /api/target-intelligence/search` in the browser and fulfill it with a synthetic report containing three distinct evidence IDs and six scoring hits. Submit the Alzheimer disease example and verify that the candidate card displays **3 unique sources** and **6 scoring hits**. Repeat with a legacy report containing only `evidence` and `literature_hits`.
3. Inspect a report generated by the staging build from the same fixed evidence fixture. Verify that it serializes both counts and that the UI agrees with the JSON. Browser interception alone exercises only the display path.
4. Run the implemented ordering and evaluator over both archived 20-case inputs. Confirm the selected tie rule, compare every metric above, and verify that the new output files sit alongside the original evidence. No staging or production request was made during this review.

## Open issues

- Requeue B3 after the B1 implementation commit is visible. At inspection, application `HEAD` was `0f17ddb`, the B1 service was untracked, and `revision_app/TASKS.md` showed its latest fix as `running`.
- Correct the implementation brief’s frontend allowlist. The counter is rendered in `frontend/app/TargetIntelligence/page.tsx:968`, outside the authorized `frontend/components/` directory. The implementer needs that specific page in scope.
- The worker’s sentence-level manuscript review, full backend test result, frontend checks, and independent verification of a completed implementation are outstanding.

## Manuscript impact

No application change landed. The manuscript can already clarify the archived counts and metric definition. Wording that claims a deterministic numeric tie-break should wait for the fix and its regression tests.

| Section | Current wording | Proposed wording |
|---|---|---|
| `02_implementation_methods.md`, Target Intelligence step 5 | “Its hit counter of 6, linked evidence, and 27,804 activity records yielded component scores of 100, 88, and 100 and a composite of 96.4.” | “Three distinct literature source identifiers contributed six scoring hits for BACE1. With 27,804 ChEMBL activity records, its component scores were 100, 88, and 100, giving a composite of 96.4.” |
| `supp_S1_target_intelligence_prompts_and_scoring.md`, scoring | “Candidates with numeric composites rank first, followed by candidates with unavailable composites in UniProt accession order.” | If the verified implementation uses the accession rule evaluated here, use “Candidates are merged by UniProt accession and ranked by descending composite score. Equal numeric scores are ordered by ascending UniProt accession. Candidates with unavailable composites follow in ascending accession order.” Add the same ordering detail to Methods step 5. |
| `03_results.md`, live-source and frozen-source benchmark paragraphs | “Exact UniProt normalization F1 was 0.078.” / “Exact UniProt normalization F1 was 0.468.” | “Mean accession-set F1 against the case reference was 0.078 for live-source retrieval and 0.468 for frozen-source retrieval.” Apply the corresponding *selective accession-set F1* terminology to the guarded and held-out results and Figure 3 caption. |
| `03_results.md`, ranking results | The live-source paragraph gives NDCG@10 as 0.185 and the frozen-source paragraph gives 0.806. Both match the archived order. | If B3 adopts and verifies the tested accession rule, use “Reordering the stored candidates by descending composite score and ascending accession for ties gave mean NDCG@10 of 0.188 for live-source retrieval and 0.807 for frozen-source retrieval.” P@1, P@5, R@10, and MRR retain their published values under this rule. |