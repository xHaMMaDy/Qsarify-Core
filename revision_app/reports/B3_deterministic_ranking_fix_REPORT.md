## Summary

The Target Intelligence candidate card displays “Unique supporting source IDs” and “Scoring hits” as separate rows.\
Archived reports use the distinct IDs in `evidence` and the existing `literature_hits` value. Explicit zeroes are preserved.\
All four targeted backend tests, frontend lint, and TypeScript checks passed. Next.js compiled successfully, then the build stopped with `spawn EPERM`.

## Files changed

- `frontend/app/TargetIntelligence/page.tsx` adds two optional score explanation fields and renders the corresponding rows with the requested fallbacks.
- `revision_app/reports/B3_deterministic_ranking_fix_REPORT.md` records the result, verification, staging steps, and proposed manuscript wording.

## Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| `/TargetIntelligence` candidate card, source count | Displayed “Direct literature records” using `literature_hits`. | Displays “Unique supporting source IDs” using `unique_source_count` or the number of distinct IDs in `evidence`. | The scoped diff shows the label and fallback. Evaluating the card expression with frozen case `TI-STARTER-001` gave **3** for archived and explicit counts and **0** for an explicit zero. |
| `/TargetIntelligence` candidate card, scoring-hit count | Included the scoring-hit count under “Direct literature records.” | Displays “Scoring hits” using `scoring_hits` or `literature_hits`. | Evaluating the card expression with the same case gave **6** for archived and explicit counts and **0** for an explicit zero. |

## Commands run

- `python -B -m pytest backend/tests/test_target_intelligence_ranking.py backend/tests/test_target_intelligence.py::test_search_endpoint_returns_unavailable_composite_when_only_readiness_is_weighted -q -p no:cacheprovider` passed all four tests with `PYTHONPATH=backend` and `PYTHON_DOTENV_DISABLED=1`.
- `pnpm build` from `frontend/` compiled successfully under Next.js 15.5.29. It exited with code 1 and `spawn EPERM` while starting lint and type checks. A standalone Node child-process check with piped output and IPC reproduced the error. The build used placeholder public settings with environment-file reads disabled.
- `pnpm lint` from `frontend/` passed with zero ESLint warnings or errors. `pnpm exec tsc --noEmit --incremental false` also passed. Existing `node_modules` made installation unnecessary.
- `python -B -` invoked the existing B3 replay in memory. Both archived runs reproduced the saved deterministic metrics files byte for byte, with 20 cases per run.
- `node` evaluated both expressions extracted from the candidate card against archived, explicit, and explicit-zero versions of the BACE1 fixture. All three checks passed. `git diff --check -- frontend/app/TargetIntelligence/page.tsx` passed.

## Checks

The local fixture check exercised the card’s value expressions. Browser rendering and a complete production build are pending staging acceptance.

1. From the staging source bundle with a writable test runtime, set `PYTHONPATH=backend` and `PYTHON_DOTENV_DISABLED=1`. Run `python -m pytest backend/tests/test_target_intelligence_ranking.py backend/tests/test_target_intelligence.py::test_search_endpoint_returns_unavailable_composite_when_only_readiness_is_weighted -q` and expect four passes. Run `pnpm build` from `frontend/` and require exit code 0.
2. Before loading staging `/TargetIntelligence` in a signed-out browser, intercept `GET /api/target-intelligence/capabilities` with `{"enabled":true,"access_mode":"public"}`. Intercept `POST /api/target-intelligence/search` with the inner `report` object for case `TI-STARTER-001` from `docs/target-intelligence/benchmark_reports.v1-frozen-source.jsonl`. Add `unique_source_count: 3` and `scoring_hits: 6` to BACE1’s score explanations. Submit the Alzheimer disease example and verify “Unique supporting source IDs” shows **3** and “Scoring hits” shows **6**.
3. Repeat with the original archived report and expect the same labels and values. Repeat with both explicit counts set to zero and expect **0** in each row. Keep the interceptions active for all three submissions so the requests stay out of the shared backend.

## Open issues

- A complete production build and signed-out browser verification are pending.
- No B3 `RESULTS.md` or `PROPOSED_TEXT.md` was found in the B3 experiment directory or the assigned frontend directory. This report records the verification results and proposed wording within the permitted edit scope.

## Manuscript impact

In `02_implementation_methods.md`, Target Intelligence step 6 (**Report**), the sentence “The target card displays the explanation for an unavailable composite alongside the available component scores.” omits the two evidence counts. Replace it with “The target card shows the number of unique supporting source identifiers and the scoring-hit count. It also displays the available component scores and explains why the composite is unavailable when applicable.”
