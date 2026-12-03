Follow-up to B3_deterministic_ranking (report: revision/reports/B3_deterministic_ranking_REPORT.md). An independent cross-check found the issues below. Fix every item exactly, rerun the affected scripts and checks, and update RESULTS.md / PROPOSED_TEXT.md accordingly. Small task: do not start new analyses.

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


## Scope note from the orchestrator

One item. `frontend/app/TargetIntelligence/page.tsx` was missing from the original allowlist, which is why the candidate card was left: that was the orchestrator's omission, not the worker's. The path is now yours.

Make exactly the two-row replacement the cross-check specifies, with the fallbacks as written, so saved reports keep working and an explicit zero stays zero. Add the two optional fields to the `scores.explanations` type.

Another worker is editing `backend/` right now. Do not touch it. Run `pnpm build` and `pnpm lint` from `frontend/`.
