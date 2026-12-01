# QSARify Target Intelligence Assistant

Status: local implementation substantially complete; benchmark freeze and independent-review gates remain pending  
Date: 2026-09-11  
Scope: Literature-guided target prioritisation and QSAR-readiness planning

## Purpose

This folder is the implementation and publication planning pack for the planned QSARify Target Intelligence Assistant. The assistant will accept a natural-language research question, retrieve and normalize literature and chemical evidence, rank human protein targets, explain the ranking with citations, and optionally hand a selected target to the existing Data Collection workflow.

The production redesign audit for the Target Modeling Workspace is documented
in [`TARGET_MODELING_WORKSPACE_REDESIGN_AUDIT_PLAN.md`](TARGET_MODELING_WORKSPACE_REDESIGN_AUDIT_PLAN.md).
P0 architecture, WebSocket, isolation, NFR, and readiness decisions are tracked
in [`P0_ARCHITECTURE_NFR_READINESS.md`](P0_ARCHITECTURE_NFR_READINESS.md).

The assistant is a research-support feature. It must not present medical advice, therapeutic recommendations, regulatory conclusions, or OECD validation claims.

## Confirmed product decisions

- Inputs: disease, phenotype, mechanism, gene, protein, or general research question.
- Target output: human protein targets first; genes and pathways are contextual entities.
- Evidence: human, animal, cell-line, biochemical, review, preprint, and patent evidence remain visibly separated.
- Results: top 10 by default, with filtering and pagination.
- Scores: Biological Relevance, Evidence Quality, and QSAR Readiness are displayed independently. A configurable composite score is used only for ordering.
- Default composite weights: 40% biological relevance, 30% evidence quality, 30% QSAR readiness.
- Access: administrator-selectable public or authenticated-only mode.
- Public mode: 50 analyses/day for unauthenticated users in the current local/beta configuration; saved reports, uploads, and QSARify export require authentication.
- Authenticated mode: 20 analyses/day by default.
- Providers: OpenRouter is the implemented primary gateway; OpenAI, Azure, and Anthropic are reserved configuration alternatives and are not yet implemented as runtime adapters.
- Secrets: provider keys are server-side/admin-only and never exposed to users or reports.
- Sources: Europe PMC, PubMed, ChEMBL, UniProt, OpenAlex, and Crossref in the first release.
- User material: PDF, DOI/PMID, publisher URL, or pasted text; user material is private and untrusted evidence.
- Persistence: reports and provenance are versioned; temporary inputs are deleted unless explicitly saved.
- Export: JSON, Markdown, PDF, and a confirmed handoff into Data Collection.
- Evaluation: versioned benchmark of approximately 20 diverse diseases plus independent expert review.

## Existing project anchors

The plan is grounded in the current project map and source artifacts:

- `project-info.qsarify.json` — Next.js 14, Flask/Python, Supabase PostgreSQL/RLS, Supabase JWT, ChEMBL, UniProt, existing admin and Data Collection capabilities.
- `frontend/app/DataCollection/page.tsx` — current target/data-collection workflow.
- `frontend/components/admin/PlatformSettings.tsx` — existing administrator settings surface.
- `frontend/components/admin/UserManagement.tsx` and `frontend/lib/admin/` — existing administrator and user-management boundaries.
- `frontend/lib/supabase/` and `frontend/lib/flask-proxy.ts` — current authentication/session and Flask proxy patterns.
- `backend/app.py` — current Flask routes, upload handling, authentication, ChEMBL/UniProt integration, and prediction/training boundaries.
- `docs/SYSTEM_ARCHITECTURE_REPORT.md` — current architecture and deployment assumptions.
- `docs/SECURITY_THREAT_MODEL.md` — existing threat model and release constraints.
- `docs/PUBLICATION_READINESS.md` and `docs/INTERNAL_SCIENTIFIC_REVIEW.md` — current manuscript/evidence boundaries.

## Document map

| File | Purpose |
|---|---|
| `PRODUCT_REQUIREMENTS.md` | Product scope, users, requirements, and acceptance criteria |
| `TECHNICAL_ARCHITECTURE.md` | Component architecture, data flow, boundaries, and deployment |
| `DATA_MODEL.md` | Proposed Supabase schema, ownership, retention, and provenance |
| `API_CONTRACT.md` | Draft frontend/backend API contract and error semantics |
| `REPORT_SCHEMA.json` | Machine-readable report schema for reproducible outputs |
| `UX_SPECIFICATION.md` | Page, floating entry point, states, and interaction design |
| `EVIDENCE_AND_RANKING.md` | Evidence tiers, target normalization, scoring, and LLM guardrails |
| `SECURITY_PRIVACY.md` | Auth, RLS, secrets, uploads, SSRF, prompt injection, and deletion |
| `EVALUATION_BENCHMARK.md` | Benchmark construction, expert review, metrics, and gates |
| `TEST_PLAN.md` | Unit, integration, E2E, security, scientific, and reproducibility tests |
| `IMPLEMENTATION_ROADMAP.md` | Phased delivery plan, dependencies, and stop gates |
| `EPICS_AND_STORIES.md` | Implementation epics and acceptance criteria |
| `MANUSCRIPT_IMPACT.md` | Conditions and edits required before claiming the feature in the paper |
| `DECISION_LOG.md` | Confirmed decisions, assumptions, and unresolved operational choices |
| `TRACEABILITY_MATRIX.md` | Requirement-to-code/test/evidence traceability |
| `PHASE1_IMPLEMENTATION_RECORD.md` | Implemented foundation, validation, and remaining gates |
| `CURRENT_IMPLEMENTATION_STATUS.md` | Current evidence-backed implementation, limitations, and release gates |
| `TARGET_MODELING_WORKSPACE_PLAN.md` | Implementation-ready plan for AI-guided separate/pooled QSAR modeling and deployment |
| `RELEASE_READINESS_MATRIX.md` | Requirement-to-code/API/test/E2E/UI/documentation release audit |
| `SECURITY_COST_AUDIT.md` | Current secret, path, quota, cost, and open production audit findings |
| `config.example.yaml` | Safe, non-secret configuration baseline |
| `benchmark_cases.template.csv` | Empty template for expert-reviewed benchmark cases |

## Status vocabulary

- **Confirmed**: directly supported by the current project or an explicit user decision.
- **Proposed**: design selected for implementation but not yet present in the codebase.
- **Provisional**: a starting value that must be validated experimentally.
- **Blocked**: requires an external decision, credential, deployment setting, or expert review.

## Release rule

The feature may be described as an implemented platform capability only after the implementation, security tests, benchmark evaluation, citation audit, and independent expert review are complete. Until then, manuscript text must describe it as planned or future work.
