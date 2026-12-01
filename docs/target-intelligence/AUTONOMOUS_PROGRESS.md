# Autonomous Target Intelligence Progress Log

This file is append-only. Entries distinguish implementation, verification, provisional behavior, and external blockers.

## 2026-09-11 — Initial gap closure execution

- Implemented and verified the ambiguity router: supported biological questions proceed; vague questions request clarification; unrelated questions are rejected.
- Implemented report-scoped chat with source-ID validation, structured output, Gemini Flash Lite first pass, GPT-5.6 Luna escalation, citation-limited answers, and animated frontend thinking/typing states.
- Implemented anonymous local report saving using a cookie-backed report index and browser storage for the larger payload.
- Added ChEMBL target lookup fallback and process-local caching; transient source failures are labelled as unavailable rather than silently treated as biological absence.
- Added PDF/plain-text/Markdown upload storage, bounded extraction, ownership policies, and worker-side upload source loading.
- Added durable run/worker entry points and private upload-to-run association.
- Added PDF export and a UniProt-prefill link into Data Collection; automatic data download/training remains disabled.
- Added structured LLM evidence extraction and a gated independent verifier configuration.
- Added public/authenticated quotas and JSON handling for quota failures.
- Added run cancellation/retry endpoints, attempt tracking, expiry timestamps, and worker-side expiry/failure provenance.
- Added worker-side private upload download/extraction into the evidence source list and a PDF/Markdown/JSON export path.

## 2026-09-11 — Usage accounting and quota hardening

- Fixed a production-facing schema mismatch: chat usage events are now accepted by `ti_usage_events` instead of being silently rejected by the original event-type constraint.
- Added `20260911_target_intelligence_usage_hardening.sql`, executed against the configured Supabase database, with admin usage RLS and a created-at index.
- Added an admin-only 30-day usage summary endpoint and Target Intelligence settings-panel view. It reports events/tokens by model and intentionally shows cost as unavailable when the provider does not supply a persisted cost value.
- Added durable per-day analysis quota checks using Supabase counts and the configured public/authenticated limits (10/20 in the current local/beta configuration). The existing process-local limiter remains the fallback when Supabase is unavailable.
- Added regression tests for secret-safe usage payloads and durable quota exhaustion.

## Verification after this entry

- Backend full suite: 70 tests passed.
- Frontend ESLint: passed with no warnings/errors.
- Frontend TypeScript: passed.
- Local Flask restarted on port 5051 with the updated code; invalid search requests return JSON 400 responses.
- Local Next Target Intelligence page and capabilities proxy return HTTP 200; capabilities report enabled public mode with 10 anonymous and 20 authenticated analyses/day.

## Verification evidence

- Backend full suite: 68 tests passed before the latest upload-context changes; focused target-intelligence/job tests: 8 passed afterward.
- Frontend lint and TypeScript checks pass after chat/evidence/export/intent changes.
- Production frontend builds pass; existing cookie-dependent dynamic-route warnings remain unrelated to Target Intelligence.
- OpenRouter authentication succeeded; live structured extraction and report-chat calls returned valid JSON and source-linked citations.
- Local frontend/backend services were started and exercised on ports 5001/5051.

## External/pending items

- Production queue/worker deployment and durable distributed quotas require deployment infrastructure decisions.
- Full 20-disease benchmark requires source-backed gold-case curation; no targets are invented.
- Independent expert review remains external.
- Manuscript claims remain unchanged until benchmark and expert evidence exist.
- Production queue deployment and deployment-level monitoring/alerts remain pending. Local durable quotas and the admin usage summary are implemented; budget alerts still require provider billing data and deployment notification wiring.

## 2026-09-11 — Provider cost field preservation

- Usage persistence now forwards a provider-reported `usage.cost` value into `ti_usage_events.estimated_cost` when available; no cost is invented when the provider omits it.
- Flask was restarted on port 5051 after this refinement and the backend suite remained at 70 passing tests.

## 2026-09-11 — ChEMBL uncertainty and handoff traceability

- ChEMBL enrichment now distinguishes `not_found`, `temporarily_unavailable`, and successful activity lookup states. Temporary failures no longer receive the misleading `Biologically relevant, QSAR-unready` label; their QSAR score is unavailable and the composite uses only the available biological/evidence components.
- The Data Collection handoff now carries and displays the selected target name, ChEMBL target ID, and up to five source IDs alongside the prefilled UniProt accession. Retrieval and training remain explicit user actions.
- Corrected the Target Intelligence UI copy to describe the handoff as implemented, and documented that OpenRouter is the only live runtime provider adapter at present.
- Regression coverage increased the backend suite to 72 passing tests.

## 2026-09-11 — Report chat persistence

- Added the idempotent `ti_messages` migration with report ownership RLS and cascade deletion.
- Added authenticated owner-only `GET/POST/DELETE /api/target-intelligence/reports/{report_id}/messages` routes.
- Anonymous chat is restored from browser-local storage; authenticated saved-report chat is restored from Supabase and can be deleted independently of the report.
- Frontend lint and TypeScript checks remain clean; backend suite remains at 72 passing tests.

## 2026-09-11 — Verification and local cache recovery

- Deterministic report output validated against `REPORT_SCHEMA.json` using the installed JSON Schema validator.
- Bounded live retrieval after the ChEMBL change returned a real reviewed human target (`P10636`) with `chembl_status=ok`, `chembl_activity_status=ok`, and `qsar_readiness=100.0`.
- Production frontend build passed and included the new messages route. The build emitted only the existing cookie/header dynamic-route warnings.
- Browser smoke initially exposed a shared Next `.next` cache collision caused by running `next build` while `next dev` was live. The disposable cache was moved to `frontend/.next-stale-20260911-202243`, the dev server was restarted, and the handoff page then visibly showed the target name, UniProt, ChEMBL ID, and source IDs.
- Graphify refreshed the current code/SQL graph to 11,960 nodes and 16,598 edges; the human-readable report and tree were regenerated.

## 2026-09-11 — Runtime model controls

- Added a cached server-only runtime-settings reader for `allowed_models` and `max_response_tokens`.
- Evidence extraction and report chat now reject models outside the administrator allowlist and clamp provider requests to the configured token ceiling. OpenRouter remains the only implemented gateway.
- Backend verification increased to 73 passing tests; Flask was restarted with the updated enforcement.

## 2026-09-11 — API error traceability

- Target Intelligence validation, quota, source, provider, and chat failures now include a fresh non-sensitive request ID in both the JSON payload and `X-Request-ID` response header.
- Regression coverage verifies the payload/header IDs match; the live Flask smoke returned a JSON 400 with the same request ID in both locations.

## 2026-09-11 — Final local verification pass

- Frontend production build passed after the accessibility refinement; the generated `.next` build cache was moved aside before the dev server was restarted to keep local development isolated.
- Final frontend dev smoke showed the Target Intelligence page, controls, authentication links, and source list without a module/runtime error.
- Impeccable detector returned no findings for the Target Intelligence and Data Collection surfaces.
- Current local services: Flask on port 5051 and Next.js on port 5001.

## 2026-09-11 — Reference-input coverage

- Added bounded DOI, PMID, HTTPS publisher-URL, and pasted-text ingestion through the Target Intelligence search API and UI.
- DOI and PMID inputs resolve real Crossref/PubMed metadata; pasted text is retained as untrusted `USER_TEXT` evidence with a hash; publisher URLs are provenance-only and not fetched automatically.
- Added HTTPS/private URL regression coverage. Backend verification now passes 74 tests; frontend lint/TypeScript and Impeccable remain clean.

## 2026-09-11 — Reference-input security correction and build gate

- Corrected a URL-validation exception-handling bug found during live smoke: private IP rejection is no longer swallowed by hostname parsing.
- Live API verification now returns a controlled `user_reference` error for `https://127.0.0.1:8443/private`, adds no URL source, and still returns the real UniProt result.
- Production frontend build passed with the reference-input controls; the dev cache was isolated before restarting the local server. Browser accessibility smoke visibly confirmed the new input and unauthenticated upload boundary.

Reference inputs currently use the bounded direct-search path when supplied; the durable worker/run schema does not yet persist these inputs, which remains explicitly pending.

## 2026-09-11 — Durable reference-input completion

- Added `ti_runs.reference_inputs`, authenticated run API validation, worker-side reference resolution, and worker regression coverage.
- Authenticated searches with DOI/PMID/pasted-text inputs now use the durable run path; anonymous searches remain bounded direct searches.
- Production frontend build passed after this workflow change; local dev was restarted with the build cache isolated.

## 2026-09-11 — Partial-result transparency

- Added a visible partial-source-retrieval warning to report results, listing bounded source errors and explaining that scores should be interpreted with the limitation.
- Frontend lint, TypeScript, Impeccable, and isolated production build all pass after this UI change.

## 2026-09-11 — Authenticated handoff boundary

- Public users now see a sign-in handoff instead of a direct Data Collection link; authenticated users retain the prefilled target handoff.
- Password login preserves only validated internal `next` paths, preventing open-redirect behavior while returning users to the confirmed handoff.
- Frontend production build and accessibility checks pass after this authorization/UI change.

## 2026-09-11 — Results filtering and handoff gate verification

- Added client-side target filtering by name, UniProt, ChEMBL, gene, and confidence, with accessible labels and a no-match state.
- Production build passed after the filter and authenticated-handoff changes; anonymous handoff now routes through login with an internal return path.

## 2026-09-11 — Confirmed Data Collection handoff

- Added the idempotent `ti_handoffs` migration and authenticated owner-checked handoff API.
- Target cards now require a saved report, present a confirmation dialog, create a traceable handoff with recommended IC50/10,000 nM filters and source IDs, then open Data Collection. No retrieval or training starts automatically.
- Data Collection displays the handoff ID and recommended filters. Frontend lint, TypeScript, accessibility checks, and production build pass.

## 2026-09-11 — Handoff provenance hardening

- The handoff API now verifies that the submitted target, ChEMBL ID, and source IDs belong to the authenticated saved report; clients cannot manufacture a handoff from unrelated identifiers.
- Added a database ChEMBL-ID constraint and reran the isolated production build successfully.

## 2026-09-11 — Evaluation metric foundation and UniProt validation

- Added deterministic evaluation utilities for ranking precision/recall, MRR, NDCG, exact UniProt normalization, citation correctness, and audited unsupported-claim rate. The evaluator consumes supplied gold cases only and never fabricates them.
- Corrected the UniProt format validator so common P/O/Q-prefixed six-character accessions, including P10636, are accepted by the evidence harness.
- Backend verification now passes 79 tests. Source-backed benchmark curation and expert agreement remain external evaluation gates.

## 2026-09-11 — Strict benchmark aggregation

- Added `evaluate_target_intelligence_benchmark.py`, which consumes only accepted/reviewed CSV cases and saved JSONL reports, computes ranking/normalization/citation metrics, and refuses empty/proposed benchmark templates.
- Added regression tests for strict gold-case requirements and metric aggregation. Backend verification now passes 83 tests.

## 2026-09-11 — Provider adapter routing

- Added real OpenRouter, OpenAI-compatible, Azure OpenAI, and Anthropic adapter paths with server-only credentials, structured-output handling where supported, provider metadata, and bounded fallback order from administrator settings.
- Providers without configured credentials fail closed and are skipped; no mock provider or fabricated response was added. OpenRouter remains the only configured live gateway in this environment.
- Backend verification increased to 81 passing tests.
- Live report-chat smoke after the adapter refactor returned a cited JSON answer through provider `openrouter` / model `google/gemini-2.5-flash-lite` with 307 input and 56 output tokens; provider cost metadata remains handled without inventing a dollar amount.
- Correction to the prior note: durable reference-input persistence is now implemented locally; only production queue execution remains deployment-dependent.

## 2026-09-11 — Benchmark CLI gate verification

- Fixed the benchmark CLI import path so it runs from the repository root.
- The CLI now exits cleanly with code 2 and an explicit refusal when run against the current proposed/empty template, proving it cannot emit unsupported benchmark metrics.
- Backend suite remains at 83 passing tests.

## 2026-09-11 — Atomic quota consumption

- Added `consume_ti_daily_quota` with PostgreSQL advisory locking so concurrent analysis requests cannot oversubscribe a daily quota slot.
- Flask uses the atomic RPC when available and falls back safely to the prior process/Supabase count path when unavailable.
- Live search after restart returned a real target and Supabase recorded one `analysis_started` event; backend verification now passes 86 tests.

## 2026-09-11 — Handoff deletion cascade

- Changed the handoff-to-report foreign key to `ON DELETE CASCADE`, executed the safe migration, and verified the database reports `delete_rule=CASCADE`.
- This prevents derived handoff records from surviving deletion of their source report.

## 2026-09-11 — Atomic worker claiming

- Added an atomic Supabase `created -> validating` claim transition to prevent two worker processes from generating duplicate reports for the same queued run.
- Manual worker invocation also claims unprocessed runs; claimed-by-another-worker runs are reported as skipped instead of being retried concurrently.
- Added regression tests; backend verification now passes 85 tests.

## 2026-09-11 — Secret-boundary audit

- Scanned current frontend build outputs, runtime logs, and capability responses for provider/service secret values and configuration leakage.
- No secret values or secret-bearing response fields were found. Matching secret-name strings were limited to dependency documentation or server-only code, not credentials or browser-exposed application configuration.

## 2026-09-11 — Upload extraction transparency

- Private upload extraction failures are now carried into report provenance and limitations instead of being silently dropped from the evidence context.
- Added regression coverage for excluded invalid uploads; backend verification now passes 88 tests.

## 2026-09-11 — Historical documentation boundary

- Marked the initial Phase 1 record as historical evidence and linked reviewers to the current implementation-status and gap-closure documents.

## 2026-09-11 — Evidence validation regression coverage

- Added validation-only tests proving unknown citation IDs are dropped, malformed UniProt accessions are nulled, and confidence values are bounded before evidence enters the report.
- Backend verification now passes 87 tests; no provider mocks or fabricated scientific outputs were added.

## 2026-09-11 — Export provenance completeness

- Markdown and PDF exports now include report version, requested source types, score version/weights, source IDs/links, source errors, target evidence IDs, labels, and missing-data explanations.
- Frontend build and export-route compilation pass after this provenance improvement.

## 2026-09-11 — Evidence-count reconciliation

- Re-ran the complete backend suite and confirmed 87 passing tests; updated the current implementation-status document to match the authoritative result.

## 2026-09-11 — Current-status documentation

- Added `CURRENT_IMPLEMENTATION_STATUS.md` as the authoritative evidence-backed status for implementation, limitations, local verification, and external release gates.
- Marked the early Phase 1 record as historical to prevent outdated pending statements from being mistaken for current state.
## 2026-09-11 — Target result pagination

- Added accessible Previous/Next pagination over filtered target cards while preserving deterministic rank order and confidence/name filters.
- Production build and Impeccable checks pass after the pagination change.

## 2026-09-11 — Final evidence-count reconciliation

- Re-ran the complete backend suite after upload-transparency coverage and confirmed 88 passing tests.
- Updated the current implementation-status document to the latest verified test and Graphify counts.

## 2026-09-11 — Disease-query sanitization and OpenAlex hardening

- Fixed `_safe_search_terms()` so disease phrases are selected before later ranking/QSAR clauses; comparison questions with multiple explicit uppercase target symbols now retain those target identifiers.
- OpenAlex now receives the same bounded sanitized query instead of raw punctuation-bearing natural-language questions, preventing its wildcard-related HTTP 400 response.
- Added four regression tests covering Parkinson disease, breast cancer, APP/MAPT/BACE1/ACHE comparison extraction, and the OpenAlex request parameter.
- Live source verification returned ranked targets for Parkinson disease, breast cancer, and the explicit comparison query with no OpenAlex source errors. The HTTP smoke route is currently protected by the already-exhausted durable anonymous daily quota and correctly returns `429 quota_exceeded`; this is persisted usage state, not a retrieval failure.
- Backend suite now passes 92 tests; frontend ESLint remains clean. Graphify was updated to 12,101 nodes, 15,255 edges, and 1,152 communities.

## 2026-09-11 — Temporary anonymous quota increase

- Preserved the existing Supabase usage history and raised `ti_admin_settings.public_daily_analyses` from 10 to 50 for local testing.
- Updated the local Flask limiter to `50 per day`, restarted the backend, and verified a real Parkinson disease search returned 10 ranked targets with no source errors.
- The limit should be reduced before public release; authenticated and chat limits were not changed.

## 2026-09-11 — Target result layout refinement

- Moved “Ask about this report” above the ranked target results so users can interrogate the evidence before reviewing the list.
- Reduced the ranked results page size from six to four targets; remaining ranks use the existing accessible Previous/Next pagination.
- Collapsed the optional DOI/PMID/publisher-URL/pasted-evidence panel by default while preserving keyboard-accessible expansion.
- Frontend lint and TypeScript checks pass; Impeccable detector returned no findings. Graphify was refreshed after the UI change.
- The collapsed reference panel and private-literature upload control now share a two-column, single-row desktop layout and stack responsively on smaller screens.
- Moved the retrieved-result count, retrieval timestamp, and Save report action into the main research card; removed the duplicate result banner below the form.
- Removed the visible Evidence harness/provider banner from the Target Intelligence UI while preserving the underlying report provenance for audit and export.
- Ran the installed Impeccable context workflow and detector; the documented `audit` subcommand is unavailable in this runner. Improved Target Intelligence readability without changing the dark identity: added a local dark reading veil, increased content-surface opacity/backdrop separation, strengthened borders, and raised secondary-text contrast across the form, chat, filters, target cards, and workflow panel.
- Refined the main research card for visual consistency: standardized the DOI/evidence and private-literature panels, added purpose-specific icons and supporting labels, and separated source context from result/save/search actions with a divider and responsive action grouping.
- Moved report-chat scope and prompt-injection handling into the provider system instruction as requested. The backend still filters citations to report-owned source IDs and labels uncited responses as provisional, but no longer blocks questions before the LLM can classify them.
- Corrected the complex-chat default from the invalid `openai/gpt-5.6-luna` route to the working OpenRouter `google/gemini-2.5-flash-lite` model. Live chat verification returned HTTP 200 with an in-scope cited answer.
- Matched Save report height and styling to Find targets and upgraded the results status from a plain pill to a numbered Retrieved/source-records status control.
- Enhanced the report-chat card with a report-grounded status badge, evidence-review header, guided suggestion group, empty conversation state, calmer responsive message alignment, clearer citation styling, and a consistent accessible composer.
- Enhanced chat behavior with automatic scroll-to-latest, focused quick suggestions, copyable assistant answers, clickable report-source citations, and retry controls for failed provider requests. Frontend lint, TypeScript, and Impeccable detector pass.
- Added administrator-selectable `chat_layout` configuration (`inline` or `docked`) to Supabase settings, the protected admin API/settings panel, and public capabilities. Applied and verified the Supabase migration with `inline` as the default; docked mode renders a responsive fixed Messenger-style panel with an reopen tab.
- Corrected docked positioning: removed the parent report card's backdrop-filter containment in docked mode, reserved the desktop right rail, and kept the panel viewport-fixed instead of card-contained.
- Matched the docked chat to a Messenger-style interaction: it starts collapsed, opens only from the bottom-right launcher, and renders as a bottom-docked panel with a bounded height rather than auto-opening over the results.
- Removed the docked-mode right-padding reservation that created a large empty column inside the report card. Ranked results now use the full card width while the chat remains an independent viewport-level bottom rail.
- Removed the forced docked-panel height that created empty space below the composer. The Messenger panel now sizes to its content and only becomes scroll-constrained when the conversation reaches the viewport maximum.
- Moved docked launcher/panel rendering into a document-level React portal so it remains visible over the footer and is no longer clipped by the report page subtree.
- Added automatic chat-language matching. Arabic questions receive Arabic answers, colloquial Egyptian wording is requested when detected, and scientific identifiers remain unchanged. Backend verification now passes 98 tests; live Arabic OpenRouter smoke returned a cited Arabic answer.

## 2026-09-12 — Target Modeling Workspace foundation

- Implemented the first incomplete Target Modeling Workspace phase from `TARGET_MODELING_WORKSPACE_PLAN.md`.
- Added idempotent Supabase migration `20260912_target_modeling_workspace.sql` for user-owned `ti_workspaces` and `ti_workspace_targets` with RLS, ownership checks, timestamps, and cascade behavior. Applied migration to the configured beta database and verified both tables and RLS.
- Added authenticated workspace APIs for default workspace loading/creation and target snapshot add/remove. Add operations verify saved-report ownership and target membership; duplicate additions are idempotent.
- Added `Target Intelligence` card actions for “Add to QSAR Study List”, saved-report prerequisite messaging, membership state, and a link to the dedicated workspace.
- Added `/TargetModelingWorkspace` with selected-target cards, score summaries, removal controls, empty state, and explicit messaging that AI planning/training are the next phase.
- Backend suite: 98 passing; frontend lint and TypeScript pass. AI plan generation, user-edited recommendations, data collection, training, evaluation, model cards, and deployment remain pending phases.

## 2026-09-12 — AI QSAR Study Plan foundation

- Added real-provider `POST /api/target-intelligence/study-plan` generation through Flask using a structured schema; no mock provider or fabricated runtime result was added.
- Added deterministic validation for separate versus pooled architecture, one-hot target identity requirements, regression/classification task selection, supported model families, mandatory scaffold-disjoint splitting, and explicit user confirmation.
- Added versioned `ti_study_plans` and `ti_study_plan_versions` persistence with RLS; applied `20260912_target_modeling_study_plans.sql` to the configured beta database.
- Added workspace UI for generating, reviewing, editing architecture, saving edits as a new version, seeing warnings/rationale/runtime estimate, and preserving the non-executing boundary. Manual task/model-family controls and execution confirmation are the next subphase.
- Added manual task and model-family override controls to the workspace, with a deterministic PATCH validation path for architecture, task types, model families, target encoding, and scaffold-disjoint splitting. User edits create a new version and remain confirmation-gated.
- Phase C gates: backend 101 tests, frontend lint/TypeScript, production build, Impeccable detector, and unauthenticated API/browser boundary checks pass. Existing unrelated dashboard cookie/header build warnings remain.

## 2026-09-12 — Workspace-to-Data Collection integration

- Added a Phase D entry slice: approved study-plan workspaces expose review-only links for each selected target into the existing ChEMBL Data Collection workflow.
- Links carry workspace ID, selected target snapshot ID, target name, UniProt, ChEMBL target ID, and explicit initial IC50/10,000 nM review defaults; DataCollection displays the workspace provenance.
- No retrieval starts automatically. The existing Run Analysis action remains the explicit data-retrieval confirmation boundary.
- Backend suite remains at 101 tests; frontend lint/TypeScript and Impeccable detector pass.
- Production build includes the workspace/Data Collection integration; existing unrelated dashboard cookie/header warnings remain.

## 2026-09-12 — Real dataset snapshot persistence

- Added idempotent `20260912_target_modeling_datasets.sql` with RLS and cascade behavior for versioned `ti_training_datasets` snapshots.
- Added authenticated owner-checked dataset API for saving real Data Collection rows and collection settings.
- Added a confirmation-gated Save dataset to Study Workspace action in Data Collection when the route carries workspace provenance.
- Applied and verified the migration in Supabase. Backend remains at 101 passing tests; frontend lint/TypeScript remain clean. Chemical curation, training, evaluation, and deployment are still pending.
- Production build includes the dataset API and Data Collection save control; existing unrelated dashboard cookie/header warnings remain.

## 2026-09-12 — Dataset curation foundation

- Added `20260912_target_modeling_dataset_curation.sql` with `curated_records` and `curation_summary` columns; applied and verified in Supabase.
- Added owner-checked curation API that loads real saved rows, runs RDKit `curate_smiles`, preserves raw records, stores curated canonical SMILES, and records missing/invalid exclusion counts.
- Added real and fixture-labelled unit coverage for valid, invalid, and missing-SMILES rows. Backend suite now passes 102 tests.
- Training, model comparison, evaluation/AD, model cards, and deployment remain pending.
- Added workspace dataset status/curation controls; frontend lint/TypeScript and Impeccable remain clean.

## 2026-09-12 — Deterministic feature preparation

- Added `20260912_target_modeling_preparation.sql` with persisted `preparation_summary` metadata.
- Added deterministic preparation using real RDKit Morgan radius-3 fingerprints, five physicochemical descriptors, scaffold identifiers, regression/classification labels, and pooled target-identity counts.
- Added owner-checked preparation API requiring a curated dataset; it marks datasets `ready_for_training` only after successful preparation and never fabricates metrics.
- Backend suite now passes 104 tests; frontend lint/TypeScript and Impeccable remain clean. Model training is the next incomplete phase.

## 2026-09-12 — Initial model training and artifact persistence

- Added deterministic scaffold-disjoint classification/regression candidate training with individual model families only; ensembles remain disabled.
- Added classification metrics (MCC, balanced accuracy, Accuracy, Precision, Recall, F1, ROC-AUC, PR-AUC) and regression metrics (RMSE, MAE, R2).
- Added Morgan-based train-reference applicability-domain summaries and target-vocabulary metadata for pooled plans.
- Added explicit-confirmation training API and owner-scoped `ti_model_artifacts` persistence with model-card metadata; deployment approval remains a separate pending phase.
- Applied `20260912_target_modeling_artifacts.sql`. Backend suite now passes 106 tests; frontend lint/TypeScript and Impeccable remain clean.
- Added workspace training controls for prepared datasets; training is explicit, model comparison is returned to the workspace, and deployment remains disabled until a later approval/deployment phase.

## 2026-09-12 — Candidate model review gate

- Added owner-scoped model-artifact review API and workspace UI for candidate metrics, AD summaries, model families, task/architecture metadata, and explicit approve/reject states.
- Approved artifacts are not deployed automatically; Model Playground deployment remains the next phase.
- Backend suite remains at 106 tests; frontend lint/TypeScript and Impeccable remain clean.
- Backend suite now passes 101 tests; frontend lint, TypeScript, production build, browser auth-boundary smoke, and Impeccable detector pass. Full authenticated plan-generation E2E remains pending because it requires an authenticated browser fixture.

## 2026-09-11 — Report-chat scope enforcement

- Added a deterministic pre-provider scope gate for report chat. LLM/provider/model questions, prompt/configuration extraction, prompt-injection attempts, and unrelated questions now receive a fixed refusal without an LLM call.
- Strengthened the provider contract to treat report text as evidence only and require source citations for substantive answers.
- Added post-response validation that filters citations to report-owned source IDs and replaces uncited or meta answers with controlled refusals.
- Added regression tests for out-of-scope, prompt-injection, unrelated-topic, uncited, and valid cited chat responses. Backend suite now passes 97 tests.

## 2026-09-12 — Approved workspace deployment and prediction slice

- Added `20260912_target_modeling_deployments.sql` with owner-scoped RLS,
  versioned ready/deactivated/failed deployment registrations, artifact digest
  and size provenance, and a rollback note that leaves source artifacts intact.
- Added server-side artifact validation and authenticated deployment prediction
  routes. The browser supplies deployment IDs only; artifact paths, joblib
  loading, ownership checks, frozen target vocabularies, and applicability
  domain calculations remain server-side.
- Added a dedicated workspace-model Model Playground for single and bulk
  prediction. Arbitrary pickle uploads remain disabled when trusted uploads are
  not explicitly enabled.
- Added pooled unknown-target rejection and deployment prediction unit tests.
- Migration applied and verified in beta Supabase with RLS enabled. Backend
  suite now passes 108 tests; frontend lint, TypeScript, and production build
  pass. Durable worker orchestration, deployment deactivation/rollback, and
  authenticated full-browser workflow evidence remain open.

## 2026-09-12 — Durable training-run orchestration

- Added `20260912_target_modeling_training_runs.sql` with RLS-protected queued,
  validating, training, evaluating, completed, failed, cancelling, cancelled,
  and expired states; progress, attempts, cancellation, expected cost/runtime,
  warnings, result summaries, and artifact IDs are persisted.
- Added an atomic worker claim path, retry-bounded background execution,
  cancellation checks, separate per-target dataset assembly, pooled multi-target
  assembly with frozen target identities, and a scheduler-compatible worker
  entry point.
- Added owner-scoped training-run APIs and changed the workspace training flow
  to create, start, and poll durable runs rather than blocking on inline model
  training.
- Added durable-worker unit coverage. Backend suite now passes 110 tests;
  frontend lint and TypeScript pass. Full production rebuild and authenticated
  end-to-end workflow evidence remain open after this slice.

## 2026-09-12 — Deployment lifecycle hardening

- Added owner-scoped deployment deactivation and atomic rollback through
  `rollback_ti_model_deployment`; source artifacts remain intact.
- Added train/test/scaffold model-card metadata to the workspace review surface.
- Applied and verified the rollback function in beta Supabase. The remaining
  release gates are authenticated full-workflow E2E, production queue
  supervision/alerts, final security and cost audits, benchmark cases, and
  independent expert review.

## 2026-09-12 — Deterministic endpoint compatibility gate

- Extended study-plan validation to reject incompatible IC50/Ki/Kd/EC50
  grouping, mixed endpoint units without normalization, and unconfirmed or
  unsupported pActivity conversions.
- Added regression tests for incompatible endpoint groups and confirmed versus
  unconfirmed pActivity conversion. Backend suite now passes 112 tests.

## 2026-09-12 — Authenticated workflow evidence

- Added a temporary, cleaned-up Supabase auth fixture for browser verification.
- Verified live target retrieval, report persistence, study-list addition, and
  real AI study-plan generation through the authenticated UI.
- Added and passed an explicitly fixture-labelled downstream E2E through
  chemical curation, feature preparation, durable training, candidate approval,
  deployment, single prediction, and bulk prediction.
- Added and passed a separate pooled two-target fixture E2E covering target
  selection, pooled training, frozen target identity, deployment, and prediction.
- Captured the deployed-playground visual artifact. The post-batching live APP
  collection path retrieved 1,878 bioactivities and completed dataset
  persistence in approximately 2.5 minutes.

## 2026-09-12 — ChEMBL collection batching

- Replaced one-request-per-molecule retrieval with bounded 50-ID ChEMBL
  molecule batches and a safe single-record fallback for failed batches.
- Added a regression test for the real batch query shape. Backend suite now
  passes 116 tests, including explicit cancellation behavior, computed
  scaffold grouping for raw ChEMBL rows, and provider-budget error classification.
- The post-optimization live collection rerun completed real dataset
  persistence; the fixture-labelled downstream E2E then passed curation,
  preparation, durable training, approval, deployment, and single/bulk
  prediction.

## 2026-09-12 — Workspace ordering hardening

- Added and applied an idempotent parent-touch trigger so target additions
  update workspace ordering and cannot be hidden behind a stale default
  workspace selection.

## 2026-09-12 — Training lifecycle visibility and responsive evidence

- Added an authenticated fixture-labelled E2E for the workspace Cancel and
  Retry controls; it passed with owner-scoped cancellation and attempt-count
  increment verification.
- Fixed the workspace UI so queued/failed training runs remain visible even
  when no dataset is attached, with an explicit empty-dataset explanation.
- Captured and inspected desktop, tablet, and mobile screenshots for the
  queued-run state.
- Re-ran the required gates: backend `116 passed`, frontend lint passed,
  TypeScript passed, production build passed, and lifecycle E2E `1 passed`.
- Impeccable detector returned no findings for the changed workspace surface.
- Refreshed Graphify: 12,286 nodes, 15,360 edges, 1,133 communities.

## 2026-09-12 — Classification evaluation review evidence

- Extended the authenticated downstream fixture to assert visible MCC,
  balanced accuracy, ROC-AUC, PR-AUC, F1, applicability-domain similarity,
  train/test counts, and scaffold counts before approval.
- Captured and inspected the full-page artifact
  `docs/target-intelligence/visual-review/workspace-model-review-classification.png`.
- The fixture passed after the assertions were added; temporary fixture users,
  workspaces, datasets, artifacts, and deployments were removed explicitly.

## 2026-09-12 — Regression evaluation review evidence

- Added an authenticated fixture-labelled regression E2E covering real curation,
  preparation, durable regression training, and pre-approval review.
- Asserted RMSE, MAE, R², applicability-domain similarity, train/test counts,
  and scaffold counts, then captured
  `docs/target-intelligence/visual-review/workspace-model-review-regression.png`.
- The regression fixture passed in `47.8s`; its temporary dependent rows and
  auth user were cleaned up explicitly.

## 2026-09-12 — Deployment contract negative-path evidence

- Added authenticated route coverage for invalid workspace IDs, missing
  deployment confirmation, and unapproved artifact deployment.
- The deployment-contract E2E passed in `29.4s`; no deployment or provider call
  was made by the negative-path checks.

## 2026-09-12 — Final local security and cost evidence

- Scanned source and browser bundles without printing secret contents.
- Confirmed no service-role value, provider-key literal, or frontend
  `NEXT_PUBLIC_*` secret declaration is present.
- Audited beta quotas: public `50/day`, authenticated `20/day`; latest 100
  usage rows sampled cost `0.9201866`; training expected provider cost `0`.
- Recorded the evidence in `FINAL_SECURITY_COST_EVIDENCE.md` and updated the
  release matrix; production alerts, distributed quotas, cross-user audit,
  benchmark, and expert review remain open.

## 2026-09-12 — Worker heartbeat hardening

- Added structured heartbeat output to
  `backend/jobs/run_workspace_training_worker.py` with UTC timestamp, worker
  name, processed/failed counts, duration, limit, and poll interval.
- One-shot worker execution now exits non-zero when a processed run fails,
  allowing schedulers to alert without exposing run payloads or secrets.
- Added two unit tests; the full backend suite now passes `118` tests.
- Production process supervision, resource limits, distributed quotas, and
  alert routing remain open deployment gates.

## 2026-09-12 — Authenticated cross-user isolation evidence

- Added and passed a two-user authenticated E2E: user A cannot read user B's
  training registry contents, inspect or cancel user B's run, or create a run
  in user B's workspace.
- The test passed in `29.8s`; the fixture workspace/run and temporary users were
  cleaned up in owner order.

## 2026-09-12 — Migration rollback audit

- Audited all 10 `20260912_target_modeling_*.sql` migrations.
- Added the missing rollback note to
  `20260912_target_modeling_preparation.sql`.
- Rechecked the set: `migration_count=10`, `missing_rollback=0`.

## 2026-09-12 — VPS deployment artifacts and benchmark starter set

- Added whole-project Docker artifacts for the Next.js frontend,
  Flask/Waitress backend, durable training worker, shared runtime volume, and
  optional Caddy HTTPS proxy.
- Validated Compose configuration with placeholder values and confirmed the
  frontend service receives no server-only credentials.
- Added 20 source-backed benchmark starter cases across 12 disease contexts;
  every row is marked `starter_pending_expert_review`.

## 2026-09-12 — Docker image optimization and smoke fixes

- Pinned pnpm 10.15.0 in Docker builds to avoid the pnpm 12 native-build
  approval failure.
- Added `pypdf==6.18.1` to the verified backend lockfile after the first backend
  image smoke exposed the missing runtime import.
- Added the backend `/health` liveness route and test; backend suite now passes
  `119` tests.
- Optimized production Docker dependencies to omit transitive CUDA NCCL from the
  CPU image; production images built successfully at frontend `333 MB` and
  backend/worker `2.56 GB` each.
- Added the lightweight personal-PC source-mounted profile with persistent
  dependency volumes; frontend/backend/worker dev images built successfully.
- Corrected production/dev image naming to `:prod` and `:dev` so one profile
  cannot overwrite the other; dev images are approximately 320 MB/298 MB.
- Added and built `:bootstrap` images for transfer to a VPS: approximately
  320 MB frontend and 298 MB backend/worker, with first-start dependency
  installation deferred to the VPS.

## 2026-09-12 — Docker image build and container smoke verification

- Frontend, backend, and training-worker images built successfully after fixing
  the pnpm version and adding the missing locked `pypdf` dependency.
- Added the backend `/health` liveness route and test; backend suite now passes
  `119` tests.
- Temporary frontend and backend containers returned HTTP 200, and the worker
  CLI entrypoint executed successfully. No VPS deployment was performed.

## 2026-09-12 — Sanitized production source package

- Created `release/qsarify-production-source-2026-09-12.zip` containing 495
  source/documentation files plus a package manifest.
- Excluded credentials, `.next`, `node_modules`, virtualenvs, logs, uploads,
  runtime state, generated workspace artifacts, old release bundles, and the
  older review archive.
- ZIP audit passed with `bad_entries=0`, trusted built-in model present,
  benchmark starter present, and no service-role/provider-key values.
- External checksum file: `release/qsarify-production-source-2026-09-12.SHA256`
  with SHA-256
  `f26c22b67e288fb96337541c7ef3f836a1d166b234492f48c52348c1b1b16b1b`.
- This is a production-update source candidate; no production/VPS deployment
  was performed.

## 2026-09-12 — Final package graph reconciliation

- Refreshed Graphify after packaging and documentation synchronization:
  15,682 nodes, 20,286 edges, 1,420 communities.
- The release package remains sanitized and its production deployment remains
  intentionally unexecuted.

## 2026-09-13 — Server source snapshot synchronization

- Inspected `qsarify-production-source-updated-2026-09-13-115439.zip` as a
  server checkout snapshot.
- Applied 634 safe source/config/test files to the local checkout; local secrets,
  generated state, model caches, server-specific rebuild paths, and unsafe
  `typescript.ignoreBuildErrors` configuration were excluded.
- Resolved the duplicate `/auth/callback` page/route conflict by retaining the
  incoming popup-capable route handler.
- Repaired the local pnpm dependency cache and verified backend `119 passed`,
  frontend lint/TypeScript/build success, and local health responses `200`.
- Created `SOURCE_SYNC_2026-09-13.md` and the sanitized merged package
  `release/qsarify-production-source-synced-final-2026-09-13.zip` containing
  587
  audited files. Its external SHA-256 checksum is
  stored in `release/qsarify-production-source-synced-final-2026-09-13.SHA256`.
- The package includes the benchmark starter cases, trusted built-in model,
  and safe `.env.example` templates; it contains no live environment values,
  generated runtime state, or server-machine-specific commands.
- The supplied server snapshot was not written back to a remote machine; the
  server must be updated by applying this sanitized package and configuring
  its deployment secrets independently.

## 2026-09-13 — Post-sync Graphify refresh

- Refreshed the project knowledge map after synchronization and packaging:
  16,547 nodes, 21,818 graph edges, and 1,541 communities.
- Graphify reported the known unsupported/empty-node warnings for some JSON
  and configuration files; source extraction completed successfully.

## 2026-09-13 — Target Modeling Workspace V2 P0 foundation

- Added shared, frozen lifecycle/role/status contracts for the backend and
  frontend plus a versioned JSON fixture.
- Added an additive, disabled-by-default Workspace V2 migration with Study
  lifecycle fields, role memberships, cross-run provenance, safe job events,
  RLS, owner-membership trigger, and Supabase Realtime publication support.
- Added a non-destructive operational rollback that disables V2 and removes
  the event table from the Realtime publication without deleting user data.
- Selected Supabase Realtime Postgres Changes as the authenticated WebSocket
  transport with polling fallback; documented the upgrade path to private
  Broadcast channels.
- Removed the environment-controlled Flask permission to deserialize arbitrary
  user PKL/joblib files. The legacy route now always requires the future
  isolated worker.
- Disposable PostgreSQL 16 verification passed owner, viewer, outsider/RLS,
  event visibility, owner trigger, and Realtime publication assertions.
- Verification: backend `134 passed`; frontend lint and TypeScript passed;
  production build passed with known unrelated dynamic-route warnings.
- No production Supabase migration or application deployment was performed.

## 2026-09-13 — Target Modeling Workspace V2 P1 Study shell

- Replaced `/TargetModelingWorkspace` with a historical Study Hub while
  retaining a legacy-compatible response when the V2 flag is disabled.
- Added URL-addressable Study routes, a persistent protocol shell, fixed Study
  tray, responsive step navigation, observed-facts overview, and accessible
  in-app confirmation dialogs.
- Added multi-Study APIs with structured errors/request IDs, archive/restore/
  delete lifecycle, 30-day archive recovery semantics, Study member roles,
  owner/admin management, and cross-run target decision handling.
- Added Target Intelligence target-to-Study selection for existing/new Studies
  and explicit cross-run decisions.
- Added P1 member-access migration and disposable PostgreSQL RLS verification
  for owner/editor/viewer/outsider behavior.
- Live browser QA inspected the Study Hub at 1440px desktop and 390px mobile.
- Verification: backend `135 passed`; frontend lint, TypeScript, and
  production build passed. Authenticated browser evidence and production
  migration execution remain release gates.

## 2026-09-13 — Target Modeling Workspace V2 P2/P3 execution foundation

- Added structured plan version hashes, deterministic validation metadata, and
  exact plan confirmation snapshots.
- Added the P2 plan editor with explicit separate/pooled/both architecture
  choices, one-hot eligibility explanation, AI-versus-user edit summary, and
  in-app confirmation.
- Added per-target durable `ti_collection_jobs`, automatic dataset persistence
  with content/source snapshots, retry/cancel routes, and a ChEMBL collection
  worker reusing the existing bounded Data Collection helpers.
- Added Supabase Realtime job-event subscription with polling fallback in the
  Study collection station and collection worker services to all Compose
  profiles.
- Disposable PostgreSQL migration/RLS verification passed through P3, including
  member access and Realtime publication setup.
- Verification: backend `142 passed`; frontend lint, TypeScript, and production
  build passed; VPS/bootstrap/dev Compose config passed.
- Dataset review, training, isolated model worker, public deployment, and
  authenticated browser E2E remain open.

## 2026-09-13 — Target Modeling Workspace V2 P4/P5 training and registry

- Added explicit `both` training scope with durable parent and separate/pooled
  child run records; training now ends at `ready_for_review`.
- Added the Study training station with dataset/version selection, task and
  architecture choices, model-family selection, in-app confirmation, cancel,
  retry, Realtime updates, and polling fallback.
- Added candidate model-card review with explicit approve/reject actions and no
  native browser dialogs.
- Added owner-scoped artifact paths, atomic manifest sidecars, checksums, and a
  short-lived isolated model worker for validation and prediction.
- Added UUID-backed public deployment metadata, unlisted/public visibility,
  owner-controlled prediction/download flags, public rate/batch limits, public
  prediction API/page, and anonymous usage tracking.
- P5 migration and disposable WSL PostgreSQL verification passed; backend is now
  `143 passed`; frontend lint and TypeScript passed.
- Remaining release gates: dataset-review station, production worker-container
  isolation, authenticated/public E2E, visual baseline matrix, deployment
  package checksum, and production migration application.
- Added the production model-worker container wiring with internal-only
  networking, non-root UID, read-only artifact mount, capability drop,
  no-new-privileges, bounded tmpfs, and backend/worker token configuration.
- All three Compose profiles validate after the worker-network changes.
- Added the retention cleanup worker; it only deletes explicitly archived
  Studies after their 30-day recovery expiry and removes owned artifact files
  after the database deletion succeeds.
- Added an atomic Supabase public-prediction quota function with per-caller,
  per-deployment, and global minute limits; old quota buckets are cleaned by
  the retention worker.
