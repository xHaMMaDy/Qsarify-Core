# Implementation Roadmap

## Phase 0 — Planning and contracts

Deliverables:

- This planning pack.
- Database migration design.
- API schemas and report schema.
- Threat model update.
- Benchmark template.

Exit gate: maintainers approve schema, access mode, provider boundary, and score version `ti-v1`.

## Phase 1 — Persistence and administration

Implement:

- Supabase tables, RLS, private storage paths, cascade deletion.
- Admin settings for feature mode, providers, model allowlist, quotas, and budget alerts.
- Usage/audit events.

Exit gate: ownership/admin/security tests pass.

## Phase 2 — Retrieval and normalization

Implement:

- Europe PMC/PubMed adapters.
- ChEMBL and UniProt adapters.
- OpenAlex/Crossref enrichment.
- DOI/PMID/URL/PDF/text input processing.
- Source caching and provenance.
- Human reviewed-target normalization.

Exit gate: fixture-based source and identifier tests pass.

## Phase 3 — Evidence graph and ranking

Implement:

- Evidence records and tiering.
- Supporting/contradictory evidence handling.
- Biological, evidence-quality, and QSAR-readiness scores.
- Configurable composite ordering.
- Deterministic report assembly.

Exit gate: score fixtures and schema validation pass; no unsupported target merge.

## Phase 4 — LLM orchestration and jobs

Implement:

- OpenRouter adapter and provider interfaces.
- OpenAI/Azure/Anthropic adapters.
- Structured-output validation.
- Async job state and progress reporting.
- Fallback and failure semantics.

Exit gate: real provider adapters are configured for the selected deployment; provider contract tests use explicitly labelled recorded fixtures or deterministic replay data, while timeout, fallback, quota, and prompt-injection tests pass. No mock provider is part of the production implementation.

## Phase 5 — Frontend and workflow handoff

Implement:

- `/TargetIntelligence` route.
- Floating main-page CTA.
- Query/upload/progress/results/evidence/report UI.
- JSON/Markdown/PDF export.
- Data Collection prefill handoff.

Exit gate: E2E flows pass in public and authenticated modes.

## Phase 6 — Evaluation and expert review

Implement:

- Versioned 20-disease benchmark.
- Automated ranking/citation/normalization metrics.
- Independent anonymous expert review.
- Reproducibility bundle.

Exit gate: provisional quality gates pass or limitations are explicitly documented.

## Phase 7 — Publication and release

Implement:

- Manuscript update only from validated results.
- New architecture/workflow figure.
- Software release notes, documentation, model/provider disclosure, and limitations.
- Final security and deployment review.

Exit gate: manuscript claims, release artifacts, and observed implementation status agree.

## Phase 8 — Target Modeling Workspace and AI orchestration

Current status: Phases A–D core slices are implemented and locally verified; durable execution and Phase E Model Playground deployment are the next incomplete gates.

Implement:

- QSAR Study List and versioned Target Modeling Workspaces.
- AI-generated, editable QSAR Study Plans with endpoint compatibility validation.
- Separate target-specific and pooled multi-target workflows with optional target-identity encoding.
- User-selected regression/classification tasks and model-family comparison.
- ChEMBL collection, curation, training, evaluation, model cards, and Model Playground deployment.
- Two confirmation gates: before execution and before deployment.

Exit gate: follow `TARGET_MODELING_WORKSPACE_PLAN.md`; scientific compatibility, reproducibility, ownership, cancellation, deployment, and prediction tests pass.
