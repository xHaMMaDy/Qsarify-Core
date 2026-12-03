<!-- saved from finalMessage by dispatcher -->

## Summary

The 0/0/1 scoring fixture reproduced the original crash. The revised Flask endpoint returned HTTP 200, retained the available scores, and explained both unavailable composites.  
The reported scores of 65.30 and 34.29 matched. An independent compound audit also confirmed the reported reduction from ten mismatches to zero.  
All 22 focused tests passed with an in-memory runtime. The full-suite pass and an unmodified production build still need verification.  
One contract defect remains. The published report schema rejects both null composites in the regression fixture.

## Files changed

This verification was read-only. The report is supplied here. The implementation diff contained six files:

| Path | Change verified |
|---|---|
| `backend/services/target_intelligence.py` | Handles zero usable weight and sorts unavailable composites after numeric ones. |
| `backend/tests/test_target_intelligence.py` | Adds endpoint and normal-scoring regressions and checks the positive-weight fallback. |
| `frontend/app/TargetIntelligence/page.tsx` | Accepts a nullable composite and displays its explanation on the affected card. |
| `frontend/lib/constants.ts` | Corrects nine named compound structures. |
| `frontend/app/ADPredictModel/page.tsx` | Reads the same seven examples from the shared list, preserving their names, order, and structures. |
| `frontend/app/ModelPlayground/page.tsx` | Corrects the Salicylic Acid button’s SMILES. |

Repository-wide status also showed the A3 briefs, worker report, and task-queue records under `revision_app/`. No other application, deployment, authentication, or rate-limit change appeared in the diff.

## Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| `POST /api/target-intelligence/search`, weights 0/0/1 | A temporary ChEMBL failure raised `ZeroDivisionError`, which the Flask handler maps to 502. | HTTP 200. P23456 scored 10.00. P12345 and P34567 followed in accession order, each with a null composite and a reason. | Ran the `HEAD` and working-tree scorers on identical fixtures, then reran the Flask endpoint regression. |
| Target Intelligence, default weights | Complete fixture scored 65.30. Temporary outage fixture scored 34.29. | Both values matched. The calculations were `0.4×65 + 0.3×56 + 0.3×75` and `(0.4×45 + 0.3×20)/0.7`. | Independent before/after scoring run and focused tests. |
| `/TargetIntelligence` result card | The failed search produced no report to render. | The card retains the available component scores, labels missing readiness as unavailable, and renders the composite explanation. | Result-card source inspection. Browser confirmation remains open. |
| Shared compounds and `/ADPredictModel` | Nine of 12 shared entries mismatched. All seven AD Predict buttons already matched. | All 12 shared entries and all seven buttons matched. The prerendered page contained all seven buttons. | RDKit InChIKey comparison against PubChemLite records and HTML button inspection. [Rivastigmine](https://pubchemlite.lcsb.uni.lu/e/compound/77991) · [Galantamine](https://pubchemlite.lcsb.uni.lu/e/compound/9651) · [Rasagiline](https://pubchemlite.lcsb.uni.lu/e/compound/3052776) |
| `/ModelPlayground` | Salicylic Acid loaded benzoic acid. | All four named buttons matched their structures, including salicylic acid. | The old and new SMILES produced the respective reference InChIKeys. [Benzoic acid](https://pubchemlite.lcsb.uni.lu/e/compound/243) · [Salicylic acid](https://pubchemlite.lcsb.uni.lu/e/compound/338) |
| Report schema | The default-weight fixture validated. | The default-weight fixture still validated. The readiness-only fixture produced exactly two validation errors, both at `scores.composite`. | Ran `Draft202012Validator.iter_errors` on the generated reports. |

## Commands run

| Command or check | Result |
|---|---|
| `git -C . diff -- backend/ frontend/app/ frontend/components/ frontend/lib/`, scoped and repository-wide `git status --porcelain`, and `git -c core.whitespace=cr-at-eol diff --check` | Reviewed all six application diffs. Whitespace check passed. |
| `python -B -m pytest -p no:cacheprovider --capture=sys tests -q` and the focused-file equivalent, from `backend/` | Both stopped before collection because `tests/conftest.py` requires a writable temporary directory. |
| Focused pytest rerun with in-memory session storage and logging, dotenv disabled, and outbound sockets blocked | **22 passed**, including the Flask endpoint test. Full-suite collection found **211 tests**. The worker’s full-suite pass count was not independently reproduced. |
| `pnpm build` and `pnpm lint` from `frontend/` | Both stopped because the existing `node_modules` directory was empty and `next` was unavailable. |
| `pnpm lint --no-cache` and `tsc --noEmit --incremental false` in the worker’s dependency-equipped copy | Both passed. All four changed frontend source files matched the working tree by hash. The copy contained `.next/standalone/server.js`, but its Next configuration enabled experimental worker threads and differed from the repository configuration. |
| In-memory Python scoring, JSON Schema, and RDKit checks | Reproduced the original exception, both reported scores, both schema errors, and the ten-to-zero compound mismatch count. |

## Checks

VERDICT: PASS WITH FIXES

**Required fix.** In `docs/target-intelligence/REPORT_SCHEMA.json`, replace `"composite": {"type": "number"}` with `"composite": {"type": ["number", "null"]}`. In the same `scores.properties` object, add `"explanations": {"type": "object", "properties": {"composite_unavailable_reason": {"type": "string"}}}`. The field is optional for numeric composites. This file was outside A3’s edit scope. Validate the readiness-only and default-weight fixture reports against the revised schema and require zero errors from both. [Report schema](<D:/AI Agents/VS Code/Qsarify.com/docs/target-intelligence/REPORT_SCHEMA.json:69>)

**Staging checks for the orchestrator**

1. Build a clean checkout using the committed lockfile and unmodified Next.js configuration and dependencies. Run `pnpm install --frozen-lockfile --ignore-scripts`, `pnpm build`, and `pnpm lint`. Confirm `.next/standalone/server.js` exists. Run `python -m pytest tests -q` from `backend/` with writable temporary storage, dotenv disabled, and `LOKY_MAX_CPU_COUNT=1`.
2. In an isolated staging fixture, use the UniProt, ChEMBL, and quota stubs from the endpoint regression. POST to `/api/target-intelligence/search` with the question `Which human protein targets are associated with Alzheimer's disease?`, `source_types: ["uniprot"]`, `llm_enhance: false`, and weights `{"biological_relevance":0,"evidence_quality":0,"qsar_readiness":1}` under `ranking_weights`. Expect HTTP 200 and the accession, score, and explanation order in the table above. Repeat without `ranking_weights`. Expect 34.29 for each outage candidate and 27.00 for P23456.
3. In a fresh anonymous browser session, intercept the capabilities request with `{"enabled":true,"access_mode":"public"}` and the search request with the readiness-only fixture response. Open `/TargetIntelligence`, enter the same question, and select **Find targets**. Confirm that both affected cards show biological relevance 45, evidence quality 20, unavailable readiness, and the explanation.
4. On `/ADPredictModel`, click each of the seven example buttons and compare `#smiles-input` with its shared entry. In a trusted preview built with `NEXT_PUBLIC_ALLOW_TRUSTED_MODEL_UPLOAD=true`, set session storage `pklLoaded` to `true`, open `/ModelPlayground`, and click **Salicylic Acid**. Expect `C1=CC=C(C(=C1)C(=O)O)O`. These button checks require no prediction submission.

## Open issues

The schema correction, clean build, full-suite rerun, and staging browser checks remain open. No hosted endpoint was called during verification.

## Manuscript impact

- **Implementation and methods, Target Intelligence, step 5 “Scoring.”** Replace the sentence beginning “A temporary ChEMBL lookup failure leaves readiness unavailable” with “A temporary failure to retrieve the ChEMBL target or its activity count leaves QSAR readiness unavailable. The composite uses the weighted mean of biological relevance and evidence quality when their weights have a positive sum. When both weights are zero, the report retains these component scores and gives a null composite with an explanation.” [Methods, line 35](<D:/AI Agents/VS Code/Qsarify.com/Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/manuscript/02_implementation_methods.md:35>)
- **Implementation and methods, Target Intelligence, step 6 “Report.”** After the sentence ending “missing data, and limitations,” add “For a candidate with an unavailable composite, the target card displays the reason alongside the component scores.” [Methods, line 37](<D:/AI Agents/VS Code/Qsarify.com/Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/manuscript/02_implementation_methods.md:37>)
- **Additional file 2, “Deterministic scores and flags.”** Replace “With all weight assigned to readiness, a temporary ChEMBL outage prevents the search from returning a composite” with “With all weight assigned to readiness, the search returns a null composite and an explanation for each candidate affected by a temporary ChEMBL outage. Candidates with numeric composites rank first, followed by affected candidates in UniProt accession order.” [Additional file 2, line 19](<D:/AI Agents/VS Code/Qsarify.com/Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/manuscript/supp_S1_target_intelligence_prompts_and_scoring.md:19>)
- **Implementation and methods, “AD Predict and Model Playground.”** No wording change is needed for the compound corrections or list consolidation. The sentence beginning “The prediction interfaces support single and batch inputs” describes input modes and molecular depictions without naming the examples. [Methods, line 73](<D:/AI Agents/VS Code/Qsarify.com/Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/manuscript/02_implementation_methods.md:73>)