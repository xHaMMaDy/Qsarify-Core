<!-- saved from finalMessage by dispatcher -->

## Summary

The Target Intelligence candidate-card fix passes source review. The card labels three distinct supporting sources and six scoring hits correctly for archived BACE1.  
Both rows preserve explicit zeroes. Both 20-case benchmark replays matched the saved outputs byte for byte.  
Frontend lint, TypeScript, and three ranking tests passed independently. A complete production build and signed-out staging check remain open.

## Files changed

The worker’s recorded file edits match its allowlist:

- `frontend/app/TargetIntelligence/page.tsx` adds two optional numeric fields and replaces one count row with two. The scoped diff contains four additions and one deletion.
- `revision_app/reports/B3_deterministic_ranking_fix_REPORT.md` records the implementation, checks, and manuscript proposal.

This verification changed no files. The read-only workspace prevented saving `revision_app/reports/B3_deterministic_ranking_fix__verify_REPORT.md`. This response is the verification report.

## Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| `/TargetIntelligence`, archived BACE1 card | “Direct literature records” showed **6**. | “Unique supporting source IDs” shows **3** and “Scoring hits” shows **6**. | Frozen case `TI-STARTER-001` contains PMIDs `42001306`, `30830576`, and `38943390`, with `literature_hits = 6`. React rendered the two source rows with those values. |
| Same card, explicit counts | The row read only `literature_hits`. | Explicit counts of **3 / 6** render as **3 / 6**. Explicit **0 / 0** renders as **0 / 0** even when the legacy values are nonzero. | React static rendering of the changed JSX against both fixture variants. |
| Same card, partially upgraded report | Only the legacy count was visible. | Each row falls back independently. A duplicate evidence ID does not increase the distinct-source count. | Node evaluation of the page expressions returned **3 / 9** with only `scoring_hits = 9`, and **1 / 6** with only `unique_source_count = 1`. |

## Commands run

| Command or check | Result |
|---|---|
| `git -C . diff -- frontend/app/TargetIntelligence/`, scoped and full `git status --porcelain`, and scoped `git diff --check` | The page was the only changed file in the frontend scope. Whitespace check passed. The worker’s run log recorded edits only to the page and its report. |
| `node` fixture checks and React static rendering | All reported card values matched. The worker’s behaviour table contains the numerical claims. |
| `python -B -` invoking `replay()` in memory | Live-source and frozen-source outputs each matched their saved metrics file byte for byte, with **20 cases each**. |
| `python -B -m pytest backend/tests/test_target_intelligence_ranking.py backend/tests/test_target_intelligence.py::test_search_endpoint_returns_unavailable_composite_when_only_readiness_is_weighted -q -p no:cacheprovider` | Stopped before collection because pytest could not create a temporary file. The worker’s run log records **4 passed**. |
| `python -B -m pytest --capture=sys --noconftest -p no:cacheprovider -q backend/tests/test_target_intelligence_ranking.py` | **3 passed** independently. The fourth, Flask endpoint test still needs a writable runtime for an independent rerun. |
| `pnpm lint --no-cache --cache-location .next/b3-review-unused-eslint-cache` and `pnpm exec tsc --noEmit --incremental false` | Both passed. ESLint reported zero warnings or errors. `frontend/node_modules` was present. |
| `pnpm build` with environment-file reads disabled and placeholder public settings | Next.js 15.5.29 started. I stopped the rerun after it made no further visible progress in the read-only workspace. The worker’s log confirms compilation followed by `spawn EPERM` and exit code 1. An independent Node child-process check reproduced `spawn EPERM`. |

## Checks

VERDICT: PASS

The two labels, optional fields, and fallback expressions match the latest fix brief exactly. The surrounding component scores, unavailable-composite explanation, and ChEMBL count remain present in the card. I found no corrective source edit to request.

For staging acceptance, the orchestrator should:

1. In a writable staging source checkout, set `PYTHONPATH=backend` and `PYTHON_DOTENV_DISABLED=1`. Run the four-test command above and require **4 passed**. From `frontend/`, run `pnpm build` and require exit code **0**.
2. In a signed-out browser, install request interceptions before opening `/TargetIntelligence`. Fulfil `GET /api/target-intelligence/capabilities` with `{"enabled":true,"access_mode":"public"}`. Fulfil `POST /api/target-intelligence/search` with the **inner `report` object** from `TI-STARTER-001` in `docs/target-intelligence/benchmark_reports.v1-frozen-source.jsonl`. Wait for the capabilities response, then submit the Alzheimer disease question.
3. On the BACE1 card, verify **Unique supporting source IDs = 3** and **Scoring hits = 6** for the original archive. Repeat with `unique_source_count: 3` and `scoring_hits: 6` in BACE1’s `scores.explanations`. Finally set both to `0` and verify **0 / 0**. Keep the interceptions active for all three submissions.

## Open issues

The production build, independent Flask endpoint rerun, and signed-out browser check remain unverified. The worker disclosed its build failure accurately. Other files are dirty in the shared checkout, but none appears in this worker’s recorded file edits.

## Manuscript impact

In `02_implementation_methods.md`, Target Intelligence step 6, **Report**, the current sentence reads “The target card displays the explanation for an unavailable composite alongside the available component scores.” It omits the two counts readers now see.

After staging acceptance, replace it with “The target card shows the number of distinct supporting source identifiers and the scoring-hit count for each candidate. It displays the available component scores and explains why a composite is unavailable when applicable.” The worked BACE1 example in Supplement S1 already records three identifiers and six hits.