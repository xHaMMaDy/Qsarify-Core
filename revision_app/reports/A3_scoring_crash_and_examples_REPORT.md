## Summary

- Target Intelligence returns HTTP 200 with the available component scores, a null composite, and an explanation when ChEMBL is unavailable and all weight is assigned to QSAR readiness.
- Candidates with numeric composites come first. Candidates with unavailable composites are ordered by UniProt accession.
- Corrected ten compound entries against PubChem. AD Predict now uses the shared list for its seven verified examples.
- All 211 backend tests passed. The standalone frontend build and lint passed in an isolated copy with Windows build workarounds.

## Files changed

- `backend/services/target_intelligence.py` handles zero usable weights and sorts unavailable composites after numeric scores.
- `backend/tests/test_target_intelligence.py` covers target and activity lookup failures, sort order, default scoring, and positive-weight fallback.
- `frontend/app/TargetIntelligence/page.tsx` accepts a null composite and displays the reason on the corresponding result card.
- `frontend/lib/constants.ts` corrects nine shared structures using PubChem SMILES.
- `frontend/app/ADPredictModel/page.tsx` uses the shared list for the seven verified example buttons.
- `frontend/app/ModelPlayground/page.tsx` corrects the Salicylic Acid button’s SMILES.
- `revision_app/reports/A3_scoring_crash_and_examples_REPORT.md` records the changes and verification.

## Behaviour before → after

| Endpoint or UI | Before | After | Evidence |
|---|---|---|---|
| `POST /api/target-intelligence/search`, weights 0/0/1 | A ChEMBL lookup failure caused `ZeroDivisionError` and HTTP 502. | HTTP 200 with the available component scores, `scores.composite: null`, and `scores.explanations.composite_unavailable_reason` for affected candidates. Numeric composites rank first. | The Flask regression test reproduced the 502 before the fix and passed afterward. |
| Target Intelligence, positive usable weight | Combined all three scores with available ChEMBL data. Rescaled the two remaining weights during a ChEMBL outage. | The same formulas produce 65.30 and 34.29 in the respective fixtures. | Normal scoring and transient ChEMBL failure tests. |
| `/TargetIntelligence` result card | The 502 prevented the report from rendering. | The card displays the reason for an unavailable composite alongside the component scores. | [Result card](<D:/AI Agents/VS Code/Qsarify.com/frontend/app/TargetIntelligence/page.tsx:965>). |
| Shared examples and `/ADPredictModel` | The shared list had nine mismatches. The seven visible AD Predict buttons already had the correct structures in a separate list. | Corrected Bisphenol A, Gallic Acid, Donepezil, Rivastigmine, Galantamine, Memantine, Celecoxib, Tacrine, and Rasagiline in the shared list. AD Predict reads its seven examples from that list. | RDKit isomeric SMILES comparison against [PubChem records](https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/2244,3672,2519,6623,370,3152,77991,9651,4054,2662,1935,3052776,338,243,702,6341,241/property/Title,SMILES,InChIKey/JSON). |
| `/ModelPlayground` | The Salicylic Acid button loaded benzoic acid. | It loads `C1=CC=C(C(=C1)C(=O)O)O`. | [Salicylic acid, CID 338](https://pubchem.ncbi.nlm.nih.gov/compound/338) and [benzoic acid, CID 243](https://pubchem.ncbi.nlm.nih.gov/compound/243). |

## Commands run

- `python -m pytest tests -q` from `backend/` passed all 211 tests with `LOKY_MAX_CPU_COUNT=1` and dotenv disabled. A first run with default Windows parallelism had seven failures. The focused Target Intelligence suite passed all 22 tests.
- `pnpm install --frozen-lockfile --ignore-scripts --config.node-linker=hoisted` installed dependencies in a temporary `frontend/` copy that had no `node_modules`. The copy excluded dotenv files.
- `pnpm build` passed in the temporary `frontend/` copy and generated `.next/standalone/server.js`. The unmodified build compiled and then hit `spawn EPERM`. The passing retry used worker threads, a temporary Next.js patch to serialize the static export worker arguments, and a hoisted install for standalone packaging. Those workarounds were confined to the temporary copy.
- `pnpm lint` passed with no ESLint warnings or errors.
- `git -c core.whitespace=cr-at-eol diff --check` passed with the existing Windows line endings.

## Checks

- The PubChem/RDKit audit found ten mismatches before the fix and zero afterward. Aspirin, racemic ibuprofen, and caffeine already matched where they appeared. The seven AD Predict button structures also matched before consolidation. The unlabeled default and placeholder structures for ethanol, ethylamine, and benzene matched their PubChem records.
- A local Next.js-to-Flask smoke test with stubbed sources returned HTTP 200 with a numeric composite followed by a null composite and its reason. The prerendered AD Predict page contained all seven example buttons.
- In an isolated staging fixture, use the UniProt and ChEMBL stubs from `test_search_endpoint_returns_unavailable_composite_when_only_readiness_is_weighted`. POST to `/api/target-intelligence/search` with the question `Which human protein targets are associated with Alzheimer's disease?`, `source_types: ["uniprot"]`, `llm_enhance: false`, and `ranking_weights: {"biological_relevance":0,"evidence_quality":0,"qsar_readiness":1}`. Expect HTTP 200, a numeric composite first, and two null composites with explanations. Repeat with `ranking_weights` omitted and confirm all three composites are numeric.
- In a fresh staging browser session, intercept `/api/target-intelligence/capabilities` with `{"enabled":true,"access_mode":"public"}` and `/api/target-intelligence/search` with the fixture response. Open `/TargetIntelligence`, enter the question, and click **Find targets**. Confirm that the affected cards show unavailable readiness and the reason for the unavailable composite.
- On staging, open `/ADPredictModel`, click **Donepezil**, and compare `#smiles-input` with the PubChem record. The hosted Docker build disables trusted uploads, so check the salicylic-acid button in an isolated preview built with `NEXT_PUBLIC_ALLOW_TRUSTED_MODEL_UPLOAD=true`. Seed session storage with `pklLoaded=true` before opening `/ModelPlayground`, click **Salicylic Acid**, and verify the input is `C1=CC=C(C(=C1)C(=O)O)O`. [Donepezil, CID 3152](https://pubchem.ncbi.nlm.nih.gov/compound/3152).

## Open issues

- The documented report schema still declares `scores.composite` as numeric. It needs to accept a number or null and document the optional explanation field. [Report schema](<D:/AI Agents/VS Code/Qsarify.com/docs/target-intelligence/REPORT_SCHEMA.json:69>).
- The unmodified `pnpm build` still needs verification on staging because the Windows sandbox rejected child processes.
- Chrome and Edge automation failed to launch or connect in the Windows sandbox. The staging browser checks are pending.

## Manuscript impact

- **Implementation and methods → Target Intelligence, step 5 “Scoring”.** Replace the sentence beginning “A temporary ChEMBL lookup failure leaves readiness unavailable” with “A temporary ChEMBL lookup failure leaves QSAR readiness unavailable. The composite is recalculated from the remaining components when their weights sum to a positive value. If their weights sum to zero, the report retains the available component scores and marks the composite as unavailable with the reason.” [Methods](<D:/AI Agents/VS Code/Qsarify.com/Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/manuscript/02_implementation_methods.md:35>).
- **Implementation and methods → Target Intelligence, step 6 “Report”.** After “The report retains the question, ranked candidates, identifiers, component scores, cited source records, retrieval provenance, missing data, and limitations,” add “When a composite is unavailable, the target card displays the reason alongside the component scores.” [Methods](<D:/AI Agents/VS Code/Qsarify.com/Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/manuscript/02_implementation_methods.md:37>).
- **Additional file 2 → “Deterministic scores and flags”.** Replace “With all weight assigned to readiness, a temporary ChEMBL outage prevents the search from returning a composite.” with “When all weight is assigned to QSAR readiness and ChEMBL target or activity retrieval is temporarily unavailable, the search returns the available component scores and a null composite with an explanation. Candidates with numeric composites appear first, followed by candidates with unavailable composites in UniProt accession order.” [Additional file 2](<D:/AI Agents/VS Code/Qsarify.com/Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/manuscript/supp_S1_target_intelligence_prompts_and_scoring.md:19>).
- **Implementation and methods → “AD Predict and Model Playground”.** The sentence beginning “The prediction interfaces support single and batch inputs” describes input modes and depictions. It requires no edit for the corrected example structures or the shared source for the AD Predict buttons. [Methods](<D:/AI Agents/VS Code/Qsarify.com/Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/manuscript/02_implementation_methods.md:73>).
