# A1_anonymous_access: anonymous, generously rate-limited use of the core flows, plus visible error messages

Author decision (2026-12-01): reviewers and the public must be able to use the core compute flows **without signing in**, with **generous** per-IP rate limits. Account-only features stay account-only.

## Required behaviour

1. These endpoints must work without an Authorization header. Signed-in users keep their current behaviour and higher limits.
   - Data Collection: `GET /api/chembl-data-stream` (SSE) and any endpoint it calls.
   - AD Predict: built-in models, `POST /api/predict` and any batch-prediction endpoint for built-in models.
   - ModelBench: upload, feature preparation, training, evaluation and tuning of non-persisted models in a session. Saving or deploying a model to a workspace stays account-only.

   Find where the 401 comes from. The Data Collection 401 is raised at `backend/app.py:661`; also check the Next.js proxy routes under `frontend/app/api/`, which may require a session before forwarding. Fix both layers.
2. Generous anonymous limits, per IP, each configurable by an env var with these defaults:
   - Data Collection: 30 jobs per hour and 200 per day.
   - AD Predict: 120 single predictions per minute and 5,000 per day; batch 30 per hour, keeping the existing per-batch row cap.
   - ModelBench training: 20 runs per hour and 100 per day, keeping the existing size and time caps.

   Reuse the existing `flask_limiter` setup. `exempt_when` or a key function should keep signed-in users on their own, higher limits. Follow the Target Intelligence anonymous pattern around `backend/app.py:379-540`, with a daily SHA-256 anonymous hash and no raw IPs stored. Keep the existing upload size, row and timeout guards; anonymous users must not get larger resources. A 429 must return JSON with a clear message and Retry-After.
3. Account-only features remain account-only, and the UI must say so clearly ("Sign in to …"): saving to a Study, Target Modeling Workspace, private literature upload, custom model registration, and model deployment.
4. Visible errors: the AD Predict page currently fails silently on 401. Every core flow must show a readable error for 4xx/5xx/429 responses and for network failure, in Data Collection, AD Predict and ModelBench. Do not show stack traces.
5. Target Intelligence → Data Collection handoff: today the "Sign in to use in Data Collection" button needs login. Let anonymous users open Data Collection prefilled with the target's UniProt accession. Saving to the Study List stays account-only.
6. Fix the wrong UI content. Verify each fact with the UniProt REST API (`https://rest.uniprot.org/uniprotkb/<acc>.json`) and PubChem or ChEMBL before writing it.
   - Data Collection example labels: P43490 is NAMPT (visfatin), not "Estrogen Receptor Alpha"; P04629 is NTRK1, not "Serotonin Receptor 1A"; P08172 is CHRM2, not "Beta-2 adrenergic receptor". Fix the labels, or replace the entries with correct accession/name pairs. The help text calls them "common Alzheimer's targets", so make the list and the wording match.
   - AD Predict examples: the "Donepezil" SMILES is wrong. Check all seven examples (Donepezil, Rivastigmine, Galantamine, Memantine, Celecoxib, Tacrine, Rasagiline) against PubChem canonical SMILES and fix every wrong one.
7. Route alias: `/ADPredict` returns 404. Add a redirect to `/ADPredictModel`.
8. Tests: add backend tests for each newly anonymous endpoint (anonymous allowed, 429 beyond the limit, signed-in path unchanged, account-only endpoints still 401), and make sure the existing tests pass. Run `pnpm build` for the frontend.

## Out of scope

Deployment, Supabase schema changes (if a schema change seems needed, describe it in Open issues instead), Cloudflare, and the model worker protocol.
