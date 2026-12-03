<!-- saved from finalMessage by dispatcher -->

## Summary

The backend ranking passes independent verification. Reversing ChEMBL completion order preserved candidate ranks with the new service and changed them with the previous service.  
All reported benchmark values matched an independent calculation from the gold CSV and 40 archived reports.  
One requested change remains incomplete. The BACE1 card still presents six scoring hits as “Direct literature records,” although its evidence contains three distinct source identifiers.  
This verification changed no files. The read-only workspace prevented saving `revision_app/reports/B3_deterministic_ranking__verify_REPORT.md`.

## Files changed

The implementation under review comprises these files:

| Path | Change |
|---|---|
| `backend/services/target_intelligence.py` | Preserves pre-enrichment input positions, orders ties, and emits both counts. |
| `backend/tests/test_target_intelligence_ranking.py` | Adds three regressions covering completion order, numeric and null ties, and evidence counts. |
| `backend/experiments/b3-deterministic-ranking/replay.py` | Reorders saved candidates and evaluates them against the archived references. |
| `backend/experiments/b3-deterministic-ranking/benchmark_metrics.live-source.deterministic.json` | Records live-source metrics and per-case candidate order and counts. |
| `backend/experiments/b3-deterministic-ranking/benchmark_metrics.frozen-source.deterministic.json` | Records the corresponding frozen-source results. |
| `docs/target-intelligence/EVIDENCE_AND_RANKING.md` | Documents the tie-break and count definitions. |
| `docs/target-intelligence/REPORT_SCHEMA.json` | Defines the two new optional count fields and the legacy alias. |
| `revision_app/reports/B3_deterministic_ranking_REPORT.md` | Records the worker’s results and identifies the unfinished card change. |

The scoped diff and status showed no edits to `backend/tests/test_target_intelligence.py` or `frontend/components/`. Every file listed in the worker’s report falls within its allowlist. Other edits exist in the shared working tree. Git status alone cannot establish their authorship.

## Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| Target Intelligence search and queued ranking | Equal numeric composites could follow ChEMBL completion order. | Candidates sort by descending reported composite, nulls last, then ascending UniProt accession, then pre-enrichment input position. | The reversed-completion regression failed at `HEAD` and passed with the working service. The numeric and null tie test passed. |
| Search response and queued report payload | Exposed `literature_hits` and the evidence list. | Explanations also expose `unique_source_count` and `scoring_hits`. The direct service and queued worker produced identical target payloads in the synthetic check. | Captured `insert_report` with an in-memory store. Distinct sources, scoring hits, and legacy hits were **3, 6, 6**. |
| `/TargetIntelligence` candidate card | Rendered “Direct literature records” from `literature_hits`. | Still renders that single count. For archived BACE1, the displayed value is 6 and the distinct-source count is 3. | Card expression at `frontend/app/TargetIntelligence/page.tsx:968` and frozen case `TI-STARTER-001`. |

| Archived run | P@1 before → after | R@10 before → after | NDCG@10 before → after | Accession-set F1 before → after |
|---|---:|---:|---:|---:|
| Live-source, 20 cases | 0.350000 → 0.350000 | 0.145833 → 0.145833 | 0.184829 → **0.187902** | 0.077801 → 0.077801 |
| Frozen-source, 20 cases | 0.900000 → 0.900000 | 0.820833 → 0.820833 | 0.805901 → **0.807184** | 0.467649 → 0.467649 |

## Commands run

| Command or check | Result |
|---|---|
| `git -C . diff -- <assigned paths>`, scoped and full `git status --porcelain`, and scoped `git diff --check` | Inspected tracked changes and read the untracked implementation files directly. The whitespace check passed. The original benchmark reports and metrics had no diff. |
| Independent `python -B -` calculation from the gold CSV and both report JSONL files | All table values matched. P@5 and MRR also matched. Verified all 172 live-source and 188 frozen-source candidate rows against the saved outputs, including accession, rank, composite, and both counts. |
| Two in-memory executions of `replay()` per archive | Both executions reproduced the corresponding JSON file byte for byte. The updated explanations schema accepted all 360 candidates in both legacy and augmented form. |
| `python -B -m pytest backend/tests -q -p no:cacheprovider` and the worker’s `-k target_intelligence` selection | Both stopped before collection because pytest could not create a temporary file. The worker’s 268 passed / 11 failed full-suite result and 43 passed selection remain independently unconfirmed. |
| Pytest on ranking, jobs, evaluation, evidence, and benchmark tests with `--noconftest --capture=sys -p no:cacheprovider`, excluding two temporary-file tests | **18 passed, 2 deselected**, including all three new tests. Running the reversed-completion regression against the service loaded from `git show HEAD:backend/services/target_intelligence.py` produced the expected assertion failure. |
| `pnpm exec tsc --noEmit --incremental false` and `pnpm lint --no-cache --cache-location .next/b3-verify-unused-eslint-cache` | Both passed. The initial lint attempt hit `EPERM` on the existing cache. `frontend/node_modules` was present. |
| `pnpm build` with dotenv reads disabled | Started under Next.js 15.5.29 and was interrupted after it made no further visible progress in the read-only workspace. A production build remains unverified. |

## Checks

VERDICT: PASS WITH FIXES

**Required fix — candidate card.** In [frontend/app/TargetIntelligence/page.tsx](</D:/AI Agents/VS Code/Qsarify.com/frontend/app/TargetIntelligence/page.tsx:968>), replace “Direct literature records” and its single `literature_hits` value with these two rows. In the same file’s `scores.explanations` type, add `unique_source_count?: number` and `scoring_hits?: number` alongside `literature_hits: number`.

| Corrected label | Value |
|---|---|
| Unique supporting source IDs | `target.scores.explanations.unique_source_count ?? new Set(target.evidence).size` |
| Scoring hits | `target.scores.explanations.scoring_hits ?? target.scores.explanations.literature_hits` |

The fallback supports saved reports and preserves explicit zeroes. The page lies outside the original worker’s exact allowlist and should be named in the follow-up task.

**Staging acceptance steps for the orchestrator**

1. From the staging source bundle with a writable test runtime, set `PYTHONPATH=backend` and `PYTHON_DOTENV_DISABLED=1`. Run `python -m pytest backend/tests/test_target_intelligence_ranking.py backend/tests/test_target_intelligence.py::test_search_endpoint_returns_unavailable_composite_when_only_readiness_is_weighted -q`. Expect all four tests to pass. Run `pnpm build` from `frontend/` and require exit code 0.
2. Open staging `/TargetIntelligence` in a signed-out browser. Before page load, intercept `GET /api/target-intelligence/capabilities` with `{"enabled":true,"access_mode":"public"}`. Intercept `POST /api/target-intelligence/search` with the **inner `report` object** from frozen case `TI-STARTER-001`. Add `unique_source_count: 3` and `scoring_hits: 6` to BACE1’s score explanations. Submit the Alzheimer disease example and verify the two rows show **3** and **6**.
3. Repeat with the original archived report, which supplies `evidence` and `literature_hits`. Expect the same labels and values. Repeat once with both explicit counts set to zero to verify that the card renders **0** for each. Browser interception keeps these checks out of the shared backend.

## Open issues

The card fix, a successful production build, and staging acceptance remain outstanding. The replay verifies the order of candidates present in the saved reports. Because the service sorts before applying `max_targets`, those reports cannot establish which additional candidates might have crossed the cutoff in a fresh retrieval.

## Manuscript impact

| Section and current wording | Proposed replacement or addition |
|---|---|
| `02_implementation_methods.md`, step 5, after “The composite is a weighted combination of the three scores.” `supp_S1_target_intelligence_prompts_and_scoring.md` currently says “Candidates with numeric composites rank first, followed by candidates with unavailable composites in UniProt accession order.” | “Candidates rank by descending composite rounded to two decimal places, with unavailable composites last. Ties are resolved by ascending UniProt accession and then by input position before ChEMBL enrichment.” Use the same rule in both sections. |
| Methods step 5, “Its hit counter of 6, linked evidence, and 27,804 activity records yielded component scores of 100, 88, and 100 and a composite of 96.4.” Supplement S1, “Its report records three unique evidence identifiers for BACE1 and a hit counter of 6.” | “BACE1 had three distinct supporting source identifiers, six scoring hits, and 27,804 ChEMBL activity records. Its component scores were 100, 88, and 100, giving a composite of 96.4.” The worked example’s first three ranks remain BACE1, CRBN, and APP. |
| Methods step 6, after “The report retains the question, ranked candidates, identifiers, component scores, cited source records, retrieval provenance, missing data, and limitations.” | “For each candidate, the report records the number of distinct supporting source identifiers and the uncapped scoring-hit count.” After the card passes staging, add “The candidate card displays both counts.” |
| `03_results.md`, “Retrieval and selective normalization,” currently reports live-source NDCG@10 of 0.185 and frozen-source NDCG@10 of 0.806. | “After deterministic reordering of the saved candidate lists, mean NDCG@10 was 0.188 for the live-source run and 0.807 for the frozen-source run.” Retain the verified P@1, P@5, R@10, and MRR values and the short-list P@5 denominator. Update Figure 3A to use the replayed frozen-source value. |
| Results and Abstract use “exact UniProt normalization F1.” Results, Figure 3, and Discussion also use “selective normalization F1.” | Use “mean UniProt accession-set F1 against the case reference” for the full-list measure and “mean selective accession-set F1 against the case reference” for the selected subset. The full-list values remain 0.078 and 0.468. Retain the frozen-source circularity and held-out paired-question overlap caveats. |
| `supp_S2_reproducibility_map.md` identifies the archived reports and original evaluator outputs. | Add `backend/experiments/b3-deterministic-ranking/replay.py` and both `benchmark_metrics.*.deterministic.json` files as the evidence for the reordered results. |