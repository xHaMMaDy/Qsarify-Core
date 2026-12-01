# Technical Architecture: Target Intelligence Assistant

## 1. Current architecture to preserve

QSARify currently combines a Next.js 14 frontend, a Flask/Python scientific backend, Supabase PostgreSQL with Row Level Security, Supabase Auth/JWT, and ChEMBL/UniProt integrations. Existing Data Collection, admin settings, upload, dashboard, and Flask-proxy patterns remain the integration points.

## 2. Proposed logical architecture

```text
Browser
  |
  | Supabase session + user question / optional upload
  v
Next.js Target Intelligence page
  |  server-side auth, validation, proxy, UI state
  v
Next.js API route / Flask proxy
  |  JWT forwarding; never exposes provider secrets
  v
Flask Target Intelligence service
  |-- Query planner and clarification
  |-- Literature adapters: Europe PMC, PubMed, OpenAlex, Crossref
  |-- Bioactivity adapters: ChEMBL
  |-- Target adapter: UniProt
  |-- Upload parser and evidence extractor
  |-- Target normalizer and evidence graph builder
  |-- Biological relevance scorer
  |-- Evidence quality scorer
  |-- QSAR readiness assessor
  |-- LLM provider adapter/router
  |-- Report assembler and export service
  v
Supabase PostgreSQL + RLS       Supabase Storage + RLS
  |                              |
  +-- reports, evidence, scores  +-- private saved uploads
  +-- jobs, quotas, audit        +-- deletion cascade
  |
  v
Existing Data Collection handoff -> ChEMBL workflow -> ModelBench
```

## 3. Component responsibilities

### Frontend

- `frontend/app/TargetIntelligence/page.tsx`: primary route.
- `frontend/components/target-intelligence/`: chat input, upload panel, progress view, target cards, score controls, evidence drawer, report/export controls.
- Main-page floating CTA: opens `/TargetIntelligence`; public mode opens directly, authenticated-only mode opens the sign-in gate.
- `frontend/components/admin/PlatformSettings.tsx`: expose feature access mode, quotas, provider/model allowlist, and budget-alert settings through protected admin APIs.

### Next.js API/proxy layer

- Validates session and request shape.
- Applies public/authenticated access mode.
- Forwards JWT to Flask using the existing proxy pattern.
- Returns structured errors and job IDs.
- Never forwards provider secrets to the browser.

### Flask scientific service

- Owns retrieval, normalization, target scoring, QSAR readiness, evidence assembly, and report creation.
- Uses adapter interfaces so sources and LLM providers can be replaced without changing ranking logic.
- Uses structured JSON between stages; free-form LLM text is not accepted as the system-of-record.

### Persistence

- Supabase PostgreSQL stores report metadata, source identifiers, evidence, scores, tasks, quotas, and audit records.
- Supabase Storage stores user uploads only after explicit save.
- RLS policies constrain every user-owned row by `auth.uid()`.
- Admin settings are protected by an existing admin predicate and are never readable by ordinary users except for safe public capability metadata.

## 4. Asynchronous execution

Research runs are tracked as state machines:

`created -> validating -> retrieving -> normalizing -> scoring -> generating_report -> completed`

Terminal states:

`failed`, `cancelled`, `expired`

The initial implementation may reuse the project’s existing background-task pattern, but durable production deployment requires a worker or queue whose job state is persisted in Supabase. A process restart must not silently convert a completed report into an untraceable answer. The beta workspace worker supports a bounded polling supervisor via `backend/jobs/run_workspace_training_worker.py --loop --poll-seconds N`, emits structured heartbeat metadata, and exits non-zero for one-shot failures; production still requires process supervision, distributed limits, resource limits, and alert routing.

For the VPS deployment shape, the repository now includes
`deploy/docker/docker-compose.vps.yml`: separate Next.js frontend,
Flask/Waitress backend, and training-worker containers share only the runtime
artifact volume. Supabase remains managed. Server-only credentials are supplied
only to backend/worker through `vps.env`; the frontend receives public Supabase
configuration and an internal backend URL. Caddy is an optional HTTPS profile.

## 5. LLM boundary

The LLM receives only:

- system instructions and output schema;
- the user question and permitted conversation context;
- retrieved, bounded evidence excerpts;
- structured target/database records;
- the required report task.

The LLM does not receive database credentials, provider keys, unrestricted files, or unfiltered database dumps. It may summarize and compare retrieved evidence, but deterministic services own identifiers, scores, source links, and final validation.

## 6. Provider adapter

```python
class LLMProvider(Protocol):
    def generate_structured_report(self, request: ReportPrompt) -> ProviderResult: ...
```

Adapters:

- `OpenRouterProvider` — primary configured gateway.
- `OpenAIProvider` — optional direct provider.
- `AzureOpenAIProvider` — optional enterprise provider.
- `AnthropicProvider` — optional provider.

The router selects an administrator-approved model, enforces token/time budgets, records provider/model identifiers, and falls back only to an explicitly configured alternative.

## 7. Deployment gates

- Production must fail closed when authentication/provider configuration is missing.
- Provider credentials must be injected through deployment secrets or a secret manager.
- Retrieval endpoints must have timeouts, retry limits, caching, and source attribution.
- The public mode must have rate limiting independent of user-controlled headers.
- Cross-origin and upload settings must follow the existing deployment-specific CORS policy.
