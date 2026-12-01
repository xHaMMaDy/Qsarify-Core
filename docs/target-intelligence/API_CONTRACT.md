# API Contract: Target Intelligence Assistant

All routes are draft contracts. The implementation must update `docs/api/openapi.json` after the route schemas stabilize.

The backend also exposes an unauthenticated `/health` liveness endpoint for
container/VPS healthchecks. It returns only a static service/status payload and
does not expose application data or configuration.

## 1. User routes

### `GET /api/target-intelligence/capabilities`

Returns safe public capability metadata:

```json
{
  "enabled": true,
  "access_mode": "public",
  "anonymous_daily_limit": 10,
  "supported_inputs": ["question", "pdf", "doi", "pmid", "url", "text"],
  "supported_sources": ["europe_pmc", "pubmed", "chembl", "uniprot", "openalex", "crossref"]
}
```

Never return provider keys, internal prompts, private model routes, or admin-only configuration.

### `POST /api/target-intelligence/uploads`

Authenticated only. Accepts PDF/metadata inputs and returns a private upload ID. Enforces 20 MB/file and 10 files/analysis defaults. Files are scanned, parsed, and held temporarily unless explicitly saved.

The first implementation accepts `multipart/form-data` with a `file` field and optional `report_id`/`persist` fields. Supported MIME types are PDF, plain text, and Markdown. Files are stored under a user-scoped private Storage path.

### `POST /api/target-intelligence/runs`

Authenticated only. Creates a durable, quota-checked research run in `created` state. It does not claim completion until a worker processes the run.

### `GET /api/target-intelligence/runs`

Authenticated only. Lists the current user’s recent research-run status and progress metadata.

### `GET /api/target-intelligence/runs/{run_id}`

Authenticated owner-only status endpoint. Returns progress, warnings, expiry, attempt count, and terminal state.

### `POST /api/target-intelligence/runs/{run_id}/cancel`

Authenticated owner-only cancellation. A cancelled run cannot be processed by the worker.

### `POST /api/target-intelligence/runs/{run_id}/retry`

Authenticated owner-only retry for failed, expired, or cancelled runs. Retries are capped at three attempts and receive a new expiry time.

### `POST /api/target-intelligence/search`

Bounded retrieval endpoint. It queries configured public sources, normalizes reviewed human UniProt targets, enriches ChEMBL availability, and may attach structured LLM evidence extraction when the server-side harness is enabled. Deterministic scores remain authoritative; LLM output is evidence-labelled and cannot silently change the ranking.

```json
{
  "question": "Which human protein targets are relevant to Alzheimer's disease?",
  "max_targets": 10,
  "source_limit": 10,
  "source_types": ["europe_pmc", "pubmed", "uniprot", "chembl"],
  "reference_inputs": ["PMID:12345678"],
  "ranking_weights": {
    "biological_relevance": 0.4,
    "evidence_quality": 0.3,
    "qsar_readiness": 0.3
  }
}
```

The endpoint is bounded, rate-limited, and returns source errors explicitly. Public analysis is limited to 10/day in the current local/beta configuration; authenticated analysis is limited to 20/day through the durable quota path when Supabase service credentials are available.

`reference_inputs` accepts up to 10 bounded DOI, PMID, HTTPS publisher-URL, or pasted-text values. DOI/PMID metadata is resolved through Crossref/PubMed; URLs are recorded as provenance and not fetched automatically.

### `POST /api/target-intelligence/chat`

Answers a follow-up question using only the supplied structured report and validated source IDs. The route applies a deterministic scope gate before provider calls, rejects model/provider/prompt/configuration questions and unrelated requests without spending provider tokens, and replaces substantive uncited answers with a controlled refusal. It returns source-linked citations, explicit limitations, `scope_status`, and model/usage metadata; it does not accept provider keys or arbitrary system instructions from the client.

### `POST /api/target-intelligence/runs` (durable workflow)

Starts a durable run.

```json
{
  "question": "Which human protein targets are most relevant to ...?",
  "input_type": "free_text",
  "source_policy": {
    "include_peer_reviewed": true,
    "include_preprints": true,
    "include_patents": true,
    "open_access_full_text_only": true
  },
  "upload_ids": [],
  "ranking_weights": {
    "biological_relevance": 0.4,
    "evidence_quality": 0.3,
    "qsar_readiness": 0.3
  },
  "save_report": false
}
```

Response:

```json
{
  "run_id": "uuid",
  "status": "created",
  "poll_url": "/api/target-intelligence/runs/uuid",
  "expires_at": "timestamp"
}
```

### `GET /api/target-intelligence/runs/{run_id}`

Returns status, stage, progress, warnings, and report ID when complete.

### `GET /api/target-intelligence/runs/{run_id}/events`

Optional SSE progress stream. Polling remains the compatibility fallback.

Event stages:

`validating`, `retrieving`, `normalizing`, `scoring`, `generating_report`, `completed`, `failed`.

### `GET /api/target-intelligence/reports/{report_id}`

Authenticated owner or permitted admin only. Returns the structured report described in `REPORT_SCHEMA.json`.

### `/api/target-intelligence/reports/{report_id}/messages`

Authenticated owner-only report chat history. `GET` restores messages, `POST` stores one bounded user/assistant message with validated citations and confidence, and `DELETE` removes the report’s chat history without deleting the report itself.

### `POST /api/target-intelligence/reports/{report_id}/save`

Promotes a temporary run into a persistent user-owned report. Requires authentication.

### `DELETE /api/target-intelligence/reports/{report_id}`

Deletes the report and all user-owned derived data according to the cascade rules.

### `GET /api/target-intelligence/reports/{report_id}/export?format=json|md|pdf`

Returns a reproducible export with report version and provenance metadata.

### `POST /api/target-intelligence/targets/{target_id}/create-project`

Authenticated only. Creates a prefilled Data Collection handoff and returns a project/handoff ID. It must not download data or train a model automatically.

### `GET /api/target-intelligence/handoffs`

Authenticated owner-only list of the user’s recent confirmed Data Collection handoffs. The route returns identifiers, source IDs, recommended filters, and timestamps; it does not retrieve data or expose other users’ handoffs.

### `GET /api/target-intelligence/workspaces`

Authenticated owner-only access to the user’s default Target Modeling Workspace and selected target snapshots. The first request creates the user’s default draft workspace if none exists.

### `POST /api/target-intelligence/workspaces`

Creates a user-owned workspace. Workspace creation does not retrieve data, generate an AI plan, train a model, or deploy anything.

### `POST /api/target-intelligence/workspaces/{workspace_id}/targets`

Adds an immutable target snapshot from a saved report to the authenticated user’s workspace. The server verifies report ownership and confirms that the target exists in the saved report. Duplicate target keys are idempotent.

### `DELETE /api/target-intelligence/workspaces/{workspace_id}/targets`

Removes one selected target snapshot from the authenticated owner’s workspace. This does not delete the source report or scientific evidence.

### `GET|POST|PATCH /api/target-intelligence/workspaces/{workspace_id}/study-plan`

Authenticated owner-only study-plan lifecycle. `POST` sends the workspace target dossier to the configured server-side LLM provider, validates the structured recommendation deterministically, and persists a new immutable plan version. `PATCH` persists validated user edits as another version. Neither operation retrieves data, trains a model, or deploys a model. Every returned plan carries `requires_user_confirmation: true`.

### Workspace → Data Collection handoff

The workspace can link a selected target into the existing `/DataCollection` route with `workspace_id`, `workspace_target_id`, `target_name`, `uniprot_id`, and `chembl_target_id`. The handoff is review-only: ChEMBL retrieval starts only when the user presses the existing Run Analysis control.

### `GET|POST /api/target-intelligence/workspaces/{workspace_id}/datasets`

Authenticated owner-only dataset snapshots. `POST` accepts real collected row objects from the existing Data Collection output, verifies workspace/target ownership, creates an incrementing dataset version, and stores collection configuration/provenance. It does not mark a dataset training-ready until later curation/validation phases.

### `POST /api/target-intelligence/workspaces/{workspace_id}/datasets/{dataset_id}/curate`

Authenticated owner-only chemical curation. The server loads the user-owned raw dataset, runs the existing RDKit curation service, preserves original rows, stores curated rows and exclusion counts, and marks the dataset `curated`. Invalid SMILES, unsupported elements, salts/standardization failures, and missing structures are excluded fail-closed.

### `POST /api/target-intelligence/workspaces/{workspace_id}/datasets/{dataset_id}/prepare`

Authenticated owner-only deterministic feature preparation. Requires a curated dataset, accepts `task_type` (`regression` or `classification`) and `pooled`, computes real Morgan fingerprints/descriptors/scaffold metadata and task/target counts, persists only the preparation summary, and marks the dataset `ready_for_training`. It does not train or deploy a model.

### `POST /api/target-intelligence/workspaces/{workspace_id}/datasets/{dataset_id}/train`

Authenticated owner-only training. Requires `confirm_training: true`, a `ready_for_training` dataset, an approved architecture, and selected individual model families. It runs deterministic scaffold-disjoint training, compares candidates, computes task metrics and AD summaries, persists candidate artifact metadata, and returns `requires_deployment_approval: true`. It never deploys automatically.

### `GET|PATCH /api/target-intelligence/workspaces/{workspace_id}/artifacts`

Authenticated owner-only model-review routes. `GET` returns candidate metrics, applicability-domain summaries, target vocabulary, and model-card metadata without exposing local artifact paths. `PATCH` accepts explicit `approved` or `rejected` review states only for previously trained artifacts.

### `GET /api/target-intelligence/deployments`

Returns the authenticated user’s ready workspace deployments. Model-card and
provenance metadata are returned; local artifact paths and service credentials
are never returned.

### `PATCH /api/target-intelligence/deployments/{deployment_id}`

`action: deactivate` removes a ready deployment from Model Playground without
deleting its artifact. `action: rollback` requires a compatible owned
deactivated deployment ID and calls an atomic database rollback function that
switches the active registration in one transaction.

### `POST /api/target-intelligence/workspaces/{workspace_id}/deployments`

Requires `artifact_id` and `confirm_deployment: true`. The owner-scoped
artifact must already be `approved`. The server validates the generated local
artifact and SHA-256 digest before persisting a versioned ready deployment.
The source candidate is marked `deployed` only after registration succeeds.
Invalid workspace IDs, missing confirmation, and unapproved artifacts return
controlled client errors before artifact validation or deployment registration.

### `POST /api/target-intelligence/workspaces/{workspace_id}/deployments/{deployment_id}/predict`

Accepts 1–500 SMILES strings and an optional `target_identity`. Pooled models
require an identity from their frozen training vocabulary; unknown identities
are rejected. Single and bulk requests use the same ordered result contract
and include applicability-domain status.

Flask’s internal deployment validation and prediction routes accept deployment
and artifact IDs only, re-check ownership/readiness server-side, and never
accept a client-supplied artifact path.

### `GET|POST /api/target-intelligence/workspaces/{workspace_id}/training-runs`

`POST` requires explicit training confirmation, ready dataset snapshots, a
validated task/architecture/model-family selection, and (for pooled studies)
at least two target datasets. It creates a durable queued run with expected
runtime/cost metadata; it does not train inline. `GET` returns owner-scoped
run progress, retry state, warnings, result summaries, and artifact IDs.
Creation is guarded by deployment-configured daily and concurrent training
limits (`QSARIFY_WORKSPACE_TRAINING_DAILY_LIMIT` and
`QSARIFY_WORKSPACE_TRAINING_CONCURRENT_LIMIT`).
The persisted artifact metrics remain task-specific: regression returns RMSE,
MAE, and R²; classification returns MCC, balanced accuracy, ROC-AUC, PR-AUC,
and F1. Clients must not relabel one task's metrics as the other task.

### `GET /api/target-intelligence/workspaces/{workspace_id}/training-runs/{run_id}`

Returns the durable run state and progress. `POST .../execute` starts the
server-side worker, `POST .../cancel` requests cancellation between stages,
and `POST .../retry` requeues failed/expired/cancelled runs up to the persisted
attempt limit. Worker claims are atomic and duplicate starts are ignored.
The workspace UI renders these states even when a run has no attached dataset,
so cancellation, failure, and retry remain observable rather than disappearing
behind the dataset section.

## 2. Admin routes

All admin routes require authenticated admin authorization and server-side verification.

- `GET /api/admin/target-intelligence/settings`
- `PATCH /api/admin/target-intelligence/settings`
- `GET /api/admin/target-intelligence/providers`
- `PUT /api/admin/target-intelligence/providers/{provider}`
- `GET /api/admin/target-intelligence/usage`
- `GET /api/admin/target-intelligence/audit`
- `POST /api/admin/target-intelligence/benchmark-versions`
- `POST /api/admin/target-intelligence/benchmark-versions/{id}/publish`

Provider update payloads contain secret references or write-only key fields. Read responses must return only redacted metadata.

## Target Modeling Workspace V2 additions

The redesigned Study Workspace uses UUID-backed routes under
`/api/target-intelligence/workspaces/:workspaceId` for Studies, members,
targets, plan versions, collection jobs, datasets, training runs, artifacts,
deployments, and the in-Study Playground. All mutating requests require the
authenticated Study role and use structured JSON errors with a request ID.

- Training accepts `separate_models`, `pooled_multitarget`, or `both`; the last
  creates a durable parent plus `separate_child` and `pooled_child` runs.
- Training candidates finish in `ready_for_review`; deployment requires a
  separate owner/admin approval flow.
- Public prediction uses `/api/public/deployments/:deploymentId/predict` and
  requires an active owner-enabled `public` or `unlisted` deployment. Guests
  cannot change models, metadata, training, or download artifacts by default.
  When the owner explicitly enables public download, the public page uses
  `/api/public/deployments/:deploymentId/download?kind=model|manifest|bundle`;
  the proxy is token-gated and resolves the artifact through deployment and
  owner UUIDs only.
- Owner/admin artifact downloads use the opaque artifact UUID and support
  `kind=model`, `kind=manifest`, and `kind=bundle`; local filesystem paths are
  never returned to clients.
- `/api/model-playground/uploaded-models` registers `.pkl`/`.joblib` files after
  isolated capability inspection. The owner must explicitly confirm the
  detected input profile before `/predict` accepts bounded numeric feature rows.
- Account deletion scheduling uses the authenticated-only
  `/api/account/deletion-request` route. The server computes a fixed 180-day
  purge date; clients can inspect or cancel a scheduled request but cannot
  shorten the retention window or execute the purge directly.

The implemented usage endpoint accepts `?days=1..90` and returns aggregate event/token totals by provider/model and UTC day. It does not return prompts, IP addresses, provider keys, or user identifiers.

## 3. Error contract

```json
{
  "error": "Daily public Target Intelligence quota reached. Try again after the limit resets.",
  "code": "quota_exceeded"
}
```

Required codes: `AUTH_REQUIRED`, `FORBIDDEN`, `QUOTA_EXCEEDED`, `UPLOAD_TOO_LARGE`, `UNSUPPORTED_FILE`, `INVALID_REQUEST`, `SOURCE_TIMEOUT`, `PROVIDER_UNAVAILABLE`, `NO_EVIDENCE`, `RUN_EXPIRED`, and `INTERNAL_ERROR`.

## 4. Validation rules

- Question length, upload count, file size, URL scheme, and URL destination are bounded server-side.
- Ranking weights must be finite, non-negative, and sum to 1 within tolerance.
- User-controlled source text is never accepted as system/developer instructions.
- Report IDs and target IDs are authorization-checked before every read/export/handoff.
