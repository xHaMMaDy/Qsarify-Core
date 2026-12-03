## Summary

The Target Intelligence report schema now accepts a numeric or null composite and defines the optional explanation field.  
Both stubbed Flask requests returned HTTP 200 and their reports passed schema validation with zero errors.  
All 211 backend tests, frontend lint, and TypeScript checks passed.  
The unmodified Next.js build compiled, then stopped with `spawn EPERM` before generating the standalone server.

## Files changed

- [docs/target-intelligence/REPORT_SCHEMA.json](<D:/AI Agents/VS Code/Qsarify.com/docs/target-intelligence/REPORT_SCHEMA.json:69>) allows null composites and defines `scores.explanations.composite_unavailable_reason` as a string when present.
- [revision_app/reports/A3_scoring_crash_and_examples_fix_REPORT.md](<D:/AI Agents/VS Code/Qsarify.com/revision_app/reports/A3_scoring_crash_and_examples_fix_REPORT.md>) records local results and the staging checks.

## Behaviour before → after

| Endpoint/UI | Before | After | Evidence |
|---|---|---|---|
| `POST /api/target-intelligence/search`, readiness-only report validation | The prior schema rejected the two null composites in the HTTP 200 fixture. | Zero schema errors. P23456 ranks first at 10.00, followed by P12345 and P34567 in accession order. Both outage candidates retain relevance 45 and evidence quality 20, with null readiness and composite and the explanation below. | Stubbed Flask POST and Draft 2020-12 validation against both schema versions. |
| `POST /api/target-intelligence/search`, default-weight report validation | The numeric fixture passed. | Zero schema errors. P12345 and P34567 tie at 34.29, ahead of P23456 at 27.00. | Stubbed Flask POST and Draft 2020-12 validation against both schema versions. |
| `scores.explanations.composite_unavailable_reason` | The schema left the property's type unconstrained. | When supplied, the reason must be a string. A numeric composite validates with the entire `explanations` object omitted. | Direct validation of numeric scores with the object omitted and with a non-string reason. |

## Commands run

- Inline `python -B -` fixture check from `backend/` used Flask's test client and `Draft202012Validator.check_schema` and `iter_errors`. Both revised-schema validations passed with zero errors. The prior schema produced two errors, both on null composites in the readiness-only report.
- `python -B -c "import dotenv, pytest; dotenv.load_dotenv = lambda *args, **kwargs: False; raise SystemExit(pytest.main(['-p', 'no:cacheprovider', 'tests', '-q']))"` from `backend/`, with writable temporary storage, `PYTHON_DOTENV_DISABLED=1`, and `LOKY_MAX_CPU_COUNT=1`, passed all 211 tests with 23 warnings.
- `pnpm install --frozen-lockfile --ignore-scripts` passed in a fresh temporary frontend copy using the committed lockfile and current working-tree sources, with dotenv files excluded.
- `pnpm build` used the unmodified Next.js configuration and installed dependencies. Compilation passed, then the lint and type-check phase stopped with `spawn EPERM`. `.next/standalone/server.js` was absent from the copy.
- `pnpm lint` passed with no ESLint warnings or errors. `pnpm exec tsc --noEmit --incremental false` passed in the same copy.
- `git -c core.whitespace=cr-at-eol diff --check` passed for tracked changes. A separate trailing-whitespace check passed for the schema file, which local Git excludes.

## Checks

The Flask fixtures used stubbed UniProt, ChEMBL, quota and usage recording, with outbound socket connections blocked. Both outage candidates returned this exact explanation.

> Composite score unavailable because all weight is assigned to QSAR readiness and ChEMBL could not be checked.

Staging checks for the orchestrator

1. In a clean checkout with the committed lockfile and unmodified Next.js configuration and dependencies, run `pnpm install --frozen-lockfile --ignore-scripts`, `pnpm build`, and `pnpm lint` from `frontend/`. Confirm `.next/standalone/server.js` exists. From `backend/`, run `python -m pytest tests -q` with writable temporary storage, dotenv disabled, and `LOKY_MAX_CPU_COUNT=1`.
2. In an isolated staging fixture, reuse the stubs in `test_search_endpoint_returns_unavailable_composite_when_only_readiness_is_weighted`. POST to `/api/target-intelligence/search` with question `Which human protein targets are associated with Alzheimer's disease?`, `source_types: ["uniprot"]`, `llm_enhance: false`, and `ranking_weights: {"biological_relevance":0,"evidence_quality":0,"qsar_readiness":1}`. Expect HTTP 200 and P23456 at 10.00, then P12345 and P34567 with null composites and the explanation above. Repeat with `ranking_weights` omitted. Expect HTTP 200, 34.29 for each outage candidate and 27.00 for P23456. Validate both reports against the revised schema.
3. In a fresh anonymous browser session, intercept `/api/target-intelligence/capabilities` with `{"enabled":true,"access_mode":"public"}` and `/api/target-intelligence/search` with the readiness-only fixture report. Open `/TargetIntelligence`, enter the same question, and select **Find targets**. On both outage cards, confirm biological relevance 45, evidence quality 20, unavailable readiness, and the explanation above.
4. On `/ADPredictModel`, click **Donepezil**, **Rivastigmine**, **Galantamine**, **Memantine**, **Celecoxib**, **Tacrine**, and **Rasagiline**. After each click, compare `#smiles-input` with the corresponding entry in `EXAMPLE_COMPOUNDS.alzheimers`. In a trusted preview built with `NEXT_PUBLIC_ALLOW_TRUSTED_MODEL_UPLOAD=true`, set session storage `pklLoaded` to `true`, open `/ModelPlayground`, and click **Salicylic Acid**. Expect `#smiles-input` to contain `C1=CC=C(C(=C1)C(=O)O)O`. The button checks end at input verification.

## Open issues

- The clean standalone build and the staging endpoint and browser checks remain pending.
- Local `.git/info/exclude` excludes the untracked schema. The orchestrator needs to include `docs/target-intelligence/REPORT_SCHEMA.json` explicitly in the reviewed commit.

## Manuscript impact

- **Implementation and methods, Target Intelligence, step 5 “Scoring.”** Replace the sentence beginning “A temporary ChEMBL lookup failure leaves readiness unavailable” with “A temporary failure to retrieve the ChEMBL target or activity count leaves QSAR readiness unavailable. When the remaining weights have a positive sum, the composite is recalculated as the weighted mean of biological relevance and evidence quality. When both remaining weights are zero, the JSON report retains the available component scores and records a null composite with an explanation.” [Methods](<D:/AI Agents/VS Code/Qsarify.com/Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/manuscript/02_implementation_methods.md:35>)
- **Implementation and methods, Target Intelligence, step 6 “Report.”** After the sentence ending “missing data, and limitations,” add “The target card displays the explanation for an unavailable composite alongside the available component scores.” This documents the earlier A3 display change. [Methods](<D:/AI Agents/VS Code/Qsarify.com/Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/manuscript/02_implementation_methods.md:37>)
- **Additional file 2, “Deterministic scores and flags.”** Replace “With all weight assigned to readiness, a temporary ChEMBL outage prevents the search from returning a composite.” with “With all weight assigned to QSAR readiness, the report retains the available component scores and records a null composite with an explanation for each candidate affected by a temporary ChEMBL outage. Candidates with numeric composites rank first, followed by candidates with unavailable composites in UniProt accession order.” [Additional file 2](<D:/AI Agents/VS Code/Qsarify.com/Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/manuscript/supp_S1_target_intelligence_prompts_and_scoring.md:19>)
- **Implementation and methods, “AD Predict and Model Playground.”** The sentence beginning “The prediction interfaces support single and batch inputs” describes input modes and depictions. The earlier A3 compound corrections and AD Predict list consolidation require no wording change. [Methods](<D:/AI Agents/VS Code/Qsarify.com/Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/manuscript/02_implementation_methods.md:73>)
