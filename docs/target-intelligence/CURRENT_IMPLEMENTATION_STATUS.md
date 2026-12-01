# Target Intelligence Current Implementation Status

Date: 2026-09-13  
Status: Local P0-P6 implementation slices are complete and verified; the
production Supabase schema and VPS application runtime are updated, and V2 is
enabled under an owner-approved staging-test waiver. Dedicated worker-container
isolation remains deferred because the VPS uses the normal source/NSSM runtime.

## Implemented and locally verified

- Deterministic Europe PMC, PubMed, UniProt, ChEMBL, OpenAlex, and Crossref retrieval with source provenance.
- ChEMBL caching, fallback lookup, and explicit `ok`, `not_found`, and `temporarily_unavailable` states.
- Separate biological relevance, evidence quality, and QSAR-readiness scores; transient ChEMBL failures do not receive a false QSAR-unready label.
- Ambiguous/out-of-scope query routing and bounded DOI/PMID/HTTPS URL/pasted-text inputs.
- Private PDF/plain-text/Markdown upload registration, bounded extraction, ownership checks, and worker-side evidence loading.
- Structured LLM evidence extraction with source/UniProt validation, configurable model allowlist/token ceiling, provider metadata, and real OpenRouter/OpenAI/Azure/Anthropic adapter paths. Only OpenRouter is configured in the current environment.
- Report-scoped chat with administrator-selectable inline or docked Messenger presentation, provider-side scope instructions, automatic user-language/dialect matching, citation validation, confidence/limitations, browser-local anonymous history, authenticated persistent history, and independent deletion.
- JSON/Markdown/PDF report export and immutable saved-report records.
- Authenticated, confirmed Data Collection handoff with RLS-protected handoff records, target/source ownership validation, recommended filters, and cascade deletion with the source report.
- Target Modeling Workspace foundation: authenticated versioned workspace, saved-report target snapshots, idempotent add/remove APIs, RLS ownership, Target Intelligence “Add to QSAR Study List” controls, and dedicated workspace view.
- Phase C: real-provider structured AI QSAR study-plan generation through Flask, deterministic architecture/task/model/split validation, versioned Supabase study-plan persistence, editable architecture/task/model-family controls, final approved decisions for separate versus pooled modeling, conditional one-hot target identity encoding, and explicit confirmation messaging. Planning/review is implemented; execution remains confirmation-gated.
- Phase D entry integration: approved study plans now expose a provenance-carrying, review-only handoff into the existing live ChEMBL Data Collection route; retrieval still requires the user’s explicit Run Analysis action.
- Phase D dataset persistence: real collected rows can be explicitly saved as versioned `ti_training_datasets` snapshots with workspace/target ownership checks and collection configuration provenance.
- Phase D chemical curation: real saved datasets can be curated through the existing RDKit standardization service; raw rows remain preserved, curated rows and exclusion summaries are versioned, and invalid/missing structures fail closed.
- Deterministic feature preparation now computes real Morgan radius-3 fingerprints, physicochemical descriptors, scaffold counts, task labels, and pooled target counts, persisting a preparation summary before training.
- Initial training slice now supports explicit-confirmation scaffold-disjoint classification/regression candidate comparison, MCC/balanced accuracy/ROC-AUC/PR-AUC/F1 or RMSE/MAE/R2, Morgan-based AD summaries, local artifact creation, and owner-scoped model metadata persistence. Deployment is implemented in beta and remains approval-gated.
- Workspace now displays candidate model metrics/AD summaries and supports explicit approve/reject review states; no approved artifact is deployed automatically.
- Phase E deployment slice: approved artifacts are validated server-side, registered in RLS-protected versioned `ti_model_deployments` records with SHA-256 provenance, and exposed through a separate workspace-model Model Playground supporting single and bulk prediction. Pooled models require and validate frozen target identity; arbitrary pickle uploads remain disabled.
- Deployment lifecycle now includes owner-scoped deactivation and an atomic database rollback operation; workspace model cards expose train/test and scaffold counts alongside metrics and AD summaries.
- Applied and verified beta migrations `20260912_target_modeling_training_runs.sql`, `20260912_target_modeling_workspace_touch.sql`, and `20260912_target_modeling_deployment_rollback.sql`; all new Target Modeling migrations include rollback notes.
- Durable training-run slice: `ti_training_runs` now provides explicit-confirmation queued runs, atomic worker claims, progress stages, cancellation requests, bounded retries, failure recovery, separate per-target assembly, pooled multi-target assembly with explicit target identity, and artifact-ID result summaries. The workspace now starts and polls these runs instead of blocking on an inline training request.
- Workspace UI now exposes a confirmation-gated “Confirm and train” action for `ready_for_training` datasets and displays the best candidate/task after training; deployment remains separate.
- Workspace UI now exposes collected dataset versions/counts/status and an explicit Run chemical curation action; training remains intentionally unavailable until the curated dataset gate passes.
- Atomic Supabase quota consumption, request IDs, worker run claiming, retry/cancel/expiry lifecycle, and admin usage/token dashboard.
- Durable report-chat quotas are now separate from search quotas: 30/day for
  anonymous identities and 100/day for authenticated users in the configured
  production project.
- Target filtering, confidence filtering, four-target pagination, report chat above the ranked results, progress states, reduced-motion support, and accessible labels.
- Deterministic benchmark metric utilities and a strict CLI that refuses empty/proposed gold-case templates.
- Training-run visibility now remains available when a queued/failed run has no
  dataset attached, with an explicit empty-dataset explanation; this preserves
  cancellation and retry visibility in all lifecycle states.
- P4/P5 workspace additions now include durable separate/pooled/both parent and
  child scopes, candidate review state, owner-scoped artifact manifests and
  checksums, short-lived model-worker deserialization, UUID-backed public
  deployment metadata, public prediction limits, and public usage events.
- P6 release evidence and remaining production gates are recorded in
  `P6_RELEASE_CHECKLIST.md`; the configured production Supabase project and VPS
  were updated on 2026-09-14 with the feature flag intentionally left off.

## Current verification snapshot (2026-09-14)

- Backend suite: `165 passed`.
- Frontend ESLint and TypeScript checks: passed.
- Production frontend build: passed; the remaining dynamic-route diagnostics
  are pre-existing unrelated Next.js messages.
- Target Workspace/public/accessibility Playwright suite: `12 passed`.
- Disposable PostgreSQL migration/RLS verifier: passed through quota-default
  alignment; all eleven V2 forward migrations now have operational rollbacks.
- Final local stack: Next standalone server on port 5001 and Flask on port
  5051; both route health checks return `200`.
- Configured Supabase migrations, including durable chat quotas, were applied on
  2026-09-14 after preserving the existing `50/day` public admin quota; the V2
  feature flag is enabled.

## Historical evidence

- Backend suite: 119 tests passed in the latest verified run, including batched ChEMBL molecule retrieval, computed-scaffold training for raw ChEMBL rows, endpoint incompatibility and pActivity confirmation gates, durable training-run progress/cancellation, pooled-target rejection, deployment prediction, provider-budget classification, worker health/heartbeat coverage, and deterministic training/AD candidate coverage.
- Authenticated E2E evidence now covers live target retrieval/report save/study-list/AI-plan generation and a fixture-labelled downstream run through curation, preparation, durable training, approval, deployment, and single/bulk prediction. The real 1,878-record APP ChEMBL collection path remains slow for the current browser timeout because it retrieves activities and molecule details.
- The post-batching live authenticated workflow now completes real APP collection and dataset persistence in approximately 2.5 minutes; the remaining downstream live training gate is covered by the explicitly fixture-labelled E2E.
- Authenticated pooled fixture E2E now passes two-target selection, pooled training with target identity, deployment, and target-required prediction.
- Authenticated downstream fixture now also verifies atomic deployment rollback through the real owner-scoped API.
- Authenticated training-lifecycle E2E now verifies owner-scoped Cancel and
  Retry transitions and captures desktop, tablet, and mobile workspace states.
- The authenticated downstream fixture now verifies the classification metric
  review surface before approval and records a full-page review artifact.
- The authenticated regression fixture now verifies RMSE, MAE, R², AD, train/test,
  and scaffold review values before approval and records a full-page artifact.
- The authenticated deployment-contract fixture now verifies invalid-ID,
  missing-confirmation, and unapproved-artifact rejection paths.
- Final local source/browser-bundle security scanning found no service-role
  value, provider-key literal, or frontend `NEXT_PUBLIC_*` secret declaration;
  quota/cost evidence is recorded in `FINAL_SECURITY_COST_EVIDENCE.md`.
- The beta training worker now emits scheduler-friendly heartbeat metadata and
  exits non-zero for failed one-shot processing; production process supervision
  and alert routing remain deployment responsibilities.
- Authenticated cross-user isolation E2E now verifies owner-scoped training
  registry, detail, cancellation, and creation boundaries.
- VPS Docker artifacts now cover the whole runtime—frontend, backend, worker,
  shared runtime volume, and optional Caddy HTTPS proxy. They are validated as
  configuration but have not been deployed to the VPS.
- A 20-case benchmark starter set is present and explicitly marked
  `starter_pending_expert_review`; it is not a frozen scientific gold set.
- Whole-project Docker images now build locally for frontend, backend, and
  training worker; temporary container health/CLI smoke checks pass. VPS
  deployment itself remains intentionally unexecuted.
- A sanitized production-update source archive is available under `release/`
  with a manifest and external SHA-256 checksum; it excludes credentials and
  generated runtime state. Production deployment remains unexecuted.
- The 2026-09-13 server-source synchronization was applied locally with
  credentials/runtime artifacts excluded; see `SOURCE_SYNC_2026-09-13.md`.
- The synchronized release candidate is
  `release/qsarify-production-source-synced-final-2026-09-13.zip`; its
  external SHA-256 is recorded beside the archive.
  It is sanitized for server transfer; no remote/VPS deployment has been
  performed.
- The redesign handoff candidate is
  `release/qsarify-target-modeling-workspace-v2-2026-09-13.zip`; its external
  SHA-256 is recorded beside the archive. It contains source, migrations, tests,
  and deployment docs only; production
  migration and VPS deployment were not performed.
- A lightweight personal-PC Compose profile now mounts source code and persists
  package volumes, avoiding repeated dependency downloads.
- A VPS bootstrap Compose profile now packages source plus slim runtimes and
  defers dependency installation to persistent VPS volumes; no VPS deployment
  has been performed.
- Migration audit now confirms rollback notes for all 10 Target Modeling
  migrations, including preparation-summary column removal.
- A subsequent live training/deployment attempt reached the AI-plan stage but received a provider `502` after repeated live plan calls; no live model/deployment claim is made from that attempt.
- Frontend ESLint and TypeScript checks passed.
- Production frontend build passed; existing cookie/header dynamic-route messages are unrelated Next.js warnings.
- Impeccable detector returned no findings for the Target Intelligence/Data Collection surfaces.
- Live local services: Next.js on port 5001; Flask on port 5051.
- Graphify current code/SQL map: 16,547 nodes and 21,818 graph edges across 1,541 communities after the 2026-09-13 source synchronization refresh. Known extraction warnings remain for JSON/config files and SQL without `tree_sitter_sql`.

## Provisional or intentionally limited

- Publisher HTTPS URLs are recorded as provenance but not fetched automatically; this is an intentional SSRF-safety boundary.
- QSAR-readiness is data-availability screening, not model validation or OECD validation.
- OpenRouter is the only configured live provider; alternative adapters fail closed unless deployment credentials are supplied.
- The synchronous search path is bounded; durable execution still requires a production worker/queue deployment.

## External release gates

- Curate and freeze approximately 20 source-backed disease cases with gold targets and evidence IDs.
- Run the benchmark against saved reports and audit citations/unsupported claims.
- Obtain anonymous independent expert review with qualification and review-date metadata.
- Configure production queue, monitoring, provider budget alerts, and deployment-level distributed quotas.
- Complete richer model-card rendering beyond the current beta summary, production-grade Model Playground operations, and the remaining operational audit of deployment deactivation/rollback.
- Complete production queue supervision/alerting and separate/pooled benchmark coverage; beta now has a polling worker supervisor command with structured heartbeat output.
- Update the manuscript only from the resulting validated evidence package.
