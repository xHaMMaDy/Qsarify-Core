# Target Modeling Workspace — Production Redesign Audit and Implementation Plan

**Status:** Audit complete; implementation not started  
**Date:** 2026-09-13  
**Scope:** Replace `/TargetModelingWorkspace` with a persistent, project-based
Study Workspace. Preserve `/TargetIntelligence` search behavior except for
target-selection/UI improvements requested by the product requirements. Do not
change AD Predict, ModelBench, or the existing Data Collection workflow in this
redesign.

## 0. Decisions and boundaries

The following decisions are treated as binding for the implementation plan:

- This is a full production redesign of the Target Modeling Workspace only.
- `/TargetIntelligence` remains the search/report entry point. It receives
  compatible target-selection actions, curated examples, landing-page discovery,
  and visual/accessibility improvements, but its scientific retrieval workflow
  remains intact.
- A user can create multiple Studies. A Study may contain targets from one or
  more reports/runs, but adding a target from another run requires an explicit
  choice: add to the current Study or create a new Study.
- Studies support owner, editor, reviewer, viewer, and administrator roles.
- Archived Studies are recoverable for 30 days and then deleted automatically if
  the user has not restored them. Account-deletion retention is 180 days before
  permanent deletion.
- The recommended initial Study capacity is **20 targets**. This is a product
  guardrail, not a scientific claim; the UI should explain how to split larger
  investigations into compatible Studies.
- A target with fewer than **50 usable activity records** receives a prominent
  QSAR-readiness warning. It is not automatically rejected; the user decides
  whether to continue after seeing the evidence and limitations.
- Deterministic backend validation remains authoritative. The AI recommends,
  explains, and proposes settings; it cannot bypass compatibility, provenance,
  ownership, safety, or execution gates.
- Separate target-specific modeling and pooled multi-target modeling are both
  supported. The user may choose one or both. One-hot target identity is offered
  only for pooled multi-target modeling with more than one target and compatible
  endpoint/unit groups.
- AI plan generation, data collection, training, approval, and deployment each
  remain explicit user actions. No LLM response directly triggers execution.
- The current VPS/Docker architecture and Supabase/Postgres job state are
  retained. WebSockets are added as a delivery channel for job events; Redis or
  another new queue is not required for the first production implementation.
- Artifacts remain on the current server filesystem, but are moved behind a
  persistent, owner-scoped, UUID-based storage boundary outside the web root.
- Uploaded PKL/joblib models are supported only through an isolated worker with
  no network access, resource limits, timeouts, checksum verification, and
  audit logging. They are never deserialized in the web process.
- Public deployments default to unlisted. Public users can predict and may
  download a model only if the owner explicitly enables public artifact
  download. Owner/admin downloads remain available through authorized routes.
- Chat persistence remains local-only for guests and server-side for
  authenticated users. The assistant may answer only from the current report,
  retrieved evidence, and cited sources. Arabic matching applies to assistant
  responses, including RTL presentation when the response is Arabic; the rest
  of the application remains LTR.
- Target accessibility is WCAG 2.2 AA. All browsers in the supported matrix
  are in scope.
- Admin support uses audited read-only inspection of user data. Impersonation is
  not part of the first release because it expands session and authorization
  risk without being required for the stated workflow.

No code, database migration, production service, or external provider was
mutated during this audit.

## 1. Current architecture map

### 1.1 Runtime topology

```text
Browser
  │
  ├─ Next.js 14 App Router, port 5001
  │    ├─ page routes and client components
  │    ├─ Supabase SSR cookie client
  │    └─ API proxy/owner routes
  │
  └─ Flask backend, port 5051
       ├─ source retrieval and deterministic scoring
       ├─ OpenRouter-backed structured extraction/chat/planning
       ├─ ChEMBL collection, curation, feature preparation
       ├─ local model training/prediction
       └─ Supabase REST-backed job and provenance persistence

Supabase
  ├─ Auth/session identity
  ├─ Target Intelligence runs/reports/sources/evidence
  ├─ Study/workspace, dataset, training, artifact, deployment records
  ├─ RLS and quota functions
  └─ private literature storage

Persistent VPS volume
  ├─ Flask session state and uploads
  ├─ training artifacts and model files
  └─ runtime data outside the frontend public root
```

The main frontend entry point is a single client component,
`frontend/app/TargetModelingWorkspace/page.tsx:16-224`. It owns workspace
loading, study-plan editing, dataset actions, training polling, candidate review,
and deployment actions in one file. `/TargetIntelligence` is also a large client
component at `frontend/app/TargetIntelligence/page.tsx:125-969`.

### 1.2 Frontend routes and surfaces

Relevant routes discovered in `frontend/app` include:

- `/TargetIntelligence` — search, report, target ranking, report chat, and
  target handoff.
- `/TargetModelingWorkspace` — current Study List/workspace UI.
- `/DataCollection` — existing collection UI reached by a handoff URL.
- `/ModelPlayground` — existing general playground.
- `/api/target-intelligence/workspaces` — current workspace creation/loading.
- `/api/target-intelligence/workspaces/[workspaceId]/targets` — target storage.
- `/api/target-intelligence/workspaces/[workspaceId]/study-plan` — AI plan.
- `/api/target-intelligence/workspaces/[workspaceId]/datasets` plus
  `curate` and `prepare` — dataset lifecycle.
- `/api/target-intelligence/workspaces/[workspaceId]/training-runs` plus
  `execute`, `cancel`, and `retry` — training lifecycle.
- `/api/target-intelligence/workspaces/[workspaceId]/artifacts` — candidate
  listing and review.
- `/api/target-intelligence/workspaces/[workspaceId]/deployments` plus
  `predict` — approved model deployment/prediction.
- `/api/target-intelligence/deployments` and
  `/api/target-intelligence/deployments/[deploymentId]` — authenticated
  deployment listing, deactivation, and rollback.

The existing approved-model surface is
`frontend/components/target-intelligence/WorkspaceModelPlayground.tsx:35-133`.
It currently supports single and bulk prediction for authenticated approved
workspace deployments, but it is not yet a public deployment registry.

### 1.3 Backend services

The current backend separates several useful responsibilities:

- `backend/services/query_intent.py:47-107` — deterministic supported,
  clarification, and out-of-scope routing.
- `backend/services/target_intelligence.py:188-492` — source retrieval,
  normalization, ChEMBL enrichment, scoring, and report construction.
- `backend/services/report_chat.py:41-130` — report-scoped structured chat,
  language matching, citation filtering, limitations, and provider metadata.
- `backend/services/study_plan.py:42-151` — structured plan schema,
  endpoint/unit compatibility validation, model allowlist, split policy, and
  one-hot architecture validation.
- `backend/services/target_intelligence_jobs.py:1-196` — durable retrieval
  worker and atomic Supabase run claiming.
- `backend/services/workspace_preparation.py` and
  `backend/services/dataset_curation.py` — deterministic chemical curation and
  preparation.
- `backend/services/workspace_training.py:128-184` — classical model family
  construction, feature creation, scaffold splitting, and training.
- `backend/services/workspace_training_jobs.py:32-230` — durable training
  worker, status progression, cancellation checks, retries, artifacts, and
  result summaries.
- `backend/services/workspace_prediction.py:31-70` — prediction and
  applicability-domain handling for approved workspace deployments.

### 1.4 Deployment topology and job model

`deploy/docker/docker-compose.vps.yml:1-82` runs backend, training worker,
frontend, and optional Caddy. The training worker polls Supabase every five
seconds and shares the persistent `qsarify_runtime` volume. The current backend
uses Waitress through `backend/run.py`, so WebSocket support requires an
explicit transport/server decision during implementation; a browser-facing
WebSocket API cannot be assumed to work through the current WSGI process.

## 2. Current workflow and state-flow map

### 2.1 Current Target Intelligence to workspace flow

```text
Target Intelligence question
  → query-intent gate
  → guest direct search OR authenticated durable run
  → live sources + ChEMBL enrichment + deterministic ranking
  → report rendered
  → authenticated user saves report
  → target card adds snapshot to the single latest workspace
  → current workspace page loads targets, plan, datasets, artifacts, runs
  → user manually hands target to /DataCollection
  → collection result must be returned/attached separately
  → curate → prepare → browser confirmation → train
  → poll training run
  → approve/reject candidate → browser confirmation → deploy
  → authenticated workspace playground
```

The direct search and durable-run split is visible at
`frontend/app/TargetIntelligence/page.tsx:358-418`. Adding a target requires an
authenticated user, a saved report, and the single workspace loaded by the
page at `frontend/app/TargetIntelligence/page.tsx:206-224` and
`frontend/app/TargetIntelligence/page.tsx:440-483`.

### 2.2 Current workspace loading and execution

`frontend/app/api/target-intelligence/workspaces/route.ts:14-59` orders
workspaces by update time and returns only one row. If none exists, it creates
`QSAR Study Workspace`. The page then performs a waterfall of four additional
requests at `frontend/app/TargetModelingWorkspace/page.tsx:38-55`.

The current page exposes plan editing, dataset curation/preparation, training,
candidate review, and deployment as adjacent sections rather than a gated
wizard. Training currently chooses only the first task type:
`frontend/app/TargetModelingWorkspace/page.tsx:128-136`. The page also uses
browser-native confirmation/alert dialogs at lines 131, 164, 172, 180, 190,
and 198, which violates the product requirement for styled in-app
confirmations.

### 2.3 Current job flow

```text
User clicks action
  → Next route validates Supabase session/ownership
  → Flask route claims or starts a run
  → worker writes status/progress to Supabase
  → browser polls status or reloads lists
  → terminal state is reflected in the page
```

The current design has useful atomic-claim and cancellation primitives, but the
browser owns a 90-second polling loop at
`frontend/app/TargetModelingWorkspace/page.tsx:135-160`. There is no durable
per-target collection-job event stream or WebSocket contract yet.

## 3. Current database and storage map

### 3.1 Target Intelligence tables

`scripts/migrations/20260911_target_intelligence.sql:8-160` defines:

- `ti_admin_settings`
- `ti_runs`
- `ti_reports`
- `ti_sources`
- `ti_targets`
- `ti_source_evidence`
- `ti_target_scores`
- `ti_uploads`
- `ti_usage_events`
- `ti_audit_events`

`ti_runs` preserves the question, source request, ranking weights, provider
route, progress, warnings, and access mode. `ti_reports` stores the versioned
structured report. RLS policies begin at line 172 and owner-scope reports and
their evidence through the owning run.

`ti_messages` stores authenticated report chat at
`scripts/migrations/20260911_target_intelligence_messages.sql:4-29`.

### 3.2 Current workspace tables

The current model is implemented through:

- `ti_workspaces` and `ti_workspace_targets` in
  `scripts/migrations/20260912_target_modeling_workspace.sql:5-57`.
- `ti_study_plans` and `ti_study_plan_versions` in
  `scripts/migrations/20260912_target_modeling_study_plans.sql`.
- `ti_training_datasets` in
  `scripts/migrations/20260912_target_modeling_datasets.sql:4-48`.
- `ti_training_runs` in
  `scripts/migrations/20260912_target_modeling_training_runs.sql:6-61`.
- `ti_model_artifacts` in
  `scripts/migrations/20260912_target_modeling_artifacts.sql:5-37`.
- `ti_model_deployments` in
  `scripts/migrations/20260912_target_modeling_deployments.sql:5-78`.

The tables have owner UUIDs and RLS, which should be preserved. The main
production gap is not the absence of a foundation; it is that the current
schema and UI model one latest workspace, do not represent per-target
collection jobs, and do not provide a complete immutable registry/public
deployment model.

### 3.3 Model storage and unsafe deserialization boundary

The backend resolves workspace artifacts below
`QSARIFY_MODEL_ARTIFACT_ROOT` at `backend/app.py:2375-2390`, then loads the
artifact with `joblib.load()` during deployment validation at
`backend/app.py:2420-2423`. General model uploads are saved and deserialized
in the Flask process at `backend/app.py:2629-2669` when enabled. This is not a
safe production boundary for untrusted PKL/joblib content.

The current path design is filesystem-safe against traversal for workspace
artifacts, but the database stores an operational `artifact_path` rather than
an immutable artifact identity. The redesign must store an opaque artifact UUID
and relative storage key; filesystem paths must never be returned to clients.

## 4. Audit findings and gaps

### P0 — must close before production release

1. **No real Study/Project collection.** The workspace API returns one latest
   workspace (`workspaces/route.ts:14-59`) instead of a historical Study list.
2. **No coherent wizard.** All operations are adjacent sections in one page;
   the user cannot resume a well-defined current step or review completed steps.
3. **Data collection is not integrated.** The workspace creates a handoff URL
   to `/DataCollection` rather than starting and tracking per-target collection
   jobs inside the Study Workspace.
4. **Untrusted model loading is in the web process.** `joblib.load()` must be
   moved to an isolated worker/container before uploaded model support is
   enabled in production.
5. **Public deployments are incomplete.** Current deployment listing requires
   the owner session and the current workspace playground does not implement
   public UUID-backed deployment URLs, public usage tracking, or guest limits.
6. **Filesystem artifact identity is incomplete.** Current local storage is
   useful for a VPS beta, but immutable versions, owner-scoped keys, atomic
   writes, download policy, and cleanup must be made explicit.
7. **Browser-native confirmations remain.** Native `confirm()` and `alert()` are
   prohibited by the product contract.
8. **WebSocket transport is not present.** The existing Waitress/W​​SGI runtime
   cannot be treated as a WebSocket server without an explicit implementation.

### P1 — required for the intended workflow

1. Cross-run target selection does not ask whether to add to the current Study
   or create a new one.
2. No collaboration/member-role model exists for editor/reviewer/viewer access.
3. Dataset rows are stored as JSONB snapshots, but dataset content hashes,
   immutable version semantics, per-target collection jobs, and reproducibility
   bundles need strengthening.
4. The UI uses only `studyPlan.task_types[0]` for training; regression and
   classification cannot be prepared as independent user-visible execution
   branches from the current screen.
5. Separate and pooled choices are represented in backend validation but are not
   presented as a clear “separate / pooled / both” execution plan with a diff of
   AI recommendation versus user edits.
6. One-hot target identity is validated in `study_plan.py`, but the UI needs a
   scientific explanation, eligibility reason, and visible vocabulary summary.
7. Dataset review is too shallow. Users need record counts by target/endpoint,
   curation exclusions, units, duplicate policy, class balance, and readiness
   before training.
8. Model candidates and deployment statuses do not yet match the required
   review vocabulary (`ready_for_review`, `approved`, `rejected`, `deploying`,
   `deployed`, `disabled`, `failed`).
9. The current frontend performs a request waterfall and browser polling instead
   of one Study summary contract plus push events.
10. The existing model upload API stores file data in a database JSON payload at
    `frontend/app/api/dashboard/models/upload/route.ts:44-69`; this must not be
    reused for production PKL/joblib artifacts.

### P2 — quality, scale, and maintainability

1. The Target Modeling page is a 224-line monolith with dense inline markup;
   its state, API contracts, and visual hierarchy should be split by wizard
   step and domain.
2. Current target and dataset lists lack an explicit virtualized/paginated
   strategy for future larger Studies.
3. There is no first-class event/audit timeline that explains who changed a
   plan, approved a candidate, deployed a version, or disabled a deployment.
4. Existing benchmark cases are explicitly marked
   `starter_pending_expert_review`; they can exercise contract behavior but
   cannot yet serve as a scientific gold standard.

## 5. Recommended information architecture

### 5.1 Selected approach: Study Workspace shell plus resumable wizard

Use a persistent Study Workspace shell with URL-addressable wizard steps:

```text
Study Hub / study list
  └─ Study Workspace
       ├─ Overview / Targets
       ├─ Plan
       ├─ Data collection
       ├─ Dataset review
       ├─ Training
       ├─ Candidate review
       ├─ Deployment
       └─ Playground
```

The current route remains compatible:

- `/TargetModelingWorkspace` redirects to the user’s Study Hub or last active
  Study.
- `/TargetModelingWorkspace/[workspaceId]` opens the Study shell.
- `/TargetModelingWorkspace/[workspaceId]/[step]` deep-links to a step.
- Existing API paths remain aliases during migration; new contracts use the
  same workspace UUID.

Desktop layout:

- **Left rail:** Study switcher, archive/new Study actions, target count, and
  step navigation.
- **Center:** only the current wizard step receives primary visual focus.
- **Right inspector:** “What the AI recommends,” scientific constraints,
  provenance, warnings, and current execution summary. It collapses into a
  drawer on smaller screens.
- **Persistent Study tray:** a compact fixed control available across routes;
  bottom-left on desktop so it does not collide with the bottom-right report
  chat. On mobile it becomes a full-width bottom sheet trigger.

The shell separates four kinds of truth with consistent labels:

1. **Observed:** retrieved source/data facts.
2. **AI recommendation:** advisory proposal with rationale/confidence.
3. **User choice:** edited/confirmed execution configuration.
4. **Execution result:** immutable job/dataset/model/deployment output.

### 5.2 Alternatives considered

#### Alternative A — one long progressive page

This keeps all sections in a single scrollable route, similar to the current
page. It has low routing cost but preserves the current cognitive-load problem,
makes resume/deep-linking difficult, and encourages users to treat unrelated
actions as one form. **Reject.**

#### Alternative B — separate Data Collection, Training, and Deployment apps

This creates clear domain boundaries but repeats the current handoff problem,
loses context, and requires users to maintain state across routes. **Reject.**

#### Alternative C — project shell plus wizard (**selected**)

This keeps a persistent Study identity while making one current decision visible
at a time. It supports resumability, historical Studies, per-step permissions,
WebSocket events, and clear gates without changing AD Predict or ModelBench.

## 6. User experience flows

### 6.1 Add target from Target Intelligence

1. User clicks **Add to Study** on a ranked target.
2. If not authenticated, an in-app auth drawer explains why persistence is
   needed and offers local report continuation.
3. If authenticated, a modal shows the target snapshot, source run, ChEMBL
   activity count, and current Studies.
4. User chooses **New Study** or an existing Study.
5. If the target comes from another run, the modal explicitly shows the source
   question and asks whether to add it to the current Study or create a new one.
6. AI may suggest a Study name. User can edit it before creation.
7. The target is added without collecting data or changing the source report.
8. A toast and persistent Study tray show the new Study and target count.

### 6.2 Study and target step

Show the original question, run date, source coverage, target cards/table,
identifiers, record availability, and warnings. Allow remove, reorder for
presentation, and add from another report. Do not silently merge target
snapshots.

### 6.3 AI plan step

The server assembles a structured target dossier. It includes target identity,
source IDs, evidence excerpts, ChEMBL counts by endpoint/unit, missing data,
and current Study constraints. It does not send arbitrary page HTML or accept
client-provided system instructions.

Render:

- an **AI recommendation** badge;
- recommendation versus current user value;
- rationale and confidence;
- endpoint/unit compatibility explanation;
- separate, pooled, or both architecture choice;
- conditional one-hot identity explanation;
- regression/classification branch selection;
- feature strategy and split strategy;
- candidate model families;
- class threshold and balance recommendation;
- applicability-domain policy;
- deterministic validation messages beside each setting.

The user can edit before continuing. Save every meaningful edit as a plan
version. The confirmation screen shows a compact before/after diff.

### 6.4 Data collection step

Show one row per selected target with custom checkboxes:

- eligible/ineligible reason;
- endpoint and unit availability;
- expected and minimum activity counts;
- collection configuration;
- queued, collecting, completed, failed, cancelled, retrying state;
- progress and collected count;
- retry and cancel actions.

The user can select individual targets or all eligible targets, then clicks
**Collect data**. Collection jobs are persisted immediately to the current
Study. There is no separate “Save dataset to Study” action.

### 6.5 Dataset review step

For each dataset version show raw count, curated count, exclusions by reason,
duplicates, missing values, endpoint/unit groups, per-target balance, content
hash, source timestamps, and the exact plan version. Curation and preparation
are explicit step actions but happen inside the Study Workspace.

### 6.6 Training step

Present separate cards for:

- target-specific models;
- pooled multi-target model;
- both, when the compatible data support both.

Each card shows task, endpoint group, target vocabulary, feature strategy,
candidate models, split strategy, estimated runtime, and warnings. The user
confirms the selected execution scope. Each execution receives an idempotency
key and creates durable runs.

### 6.7 Candidate review and deployment

The review step compares candidates using metrics, scaffold counts, class
balance, applicability domain, per-target results, warnings, and AI-versus-user
configuration. Approval is a styled in-app modal. Deployment is a second styled
modal requiring name, display name, UUID-backed route slug, description,
target/task/mode metadata, citations/disclaimer, visibility, and optional
public-download permission.

### 6.8 Responsive behavior

- **Desktop:** three-region shell; center step is 720–860px; inspector is
  collapsible; Study tray and report chat occupy separate viewport corners.
- **Tablet:** left rail becomes a compact top Study switcher; inspector becomes a
  right drawer; target/dataset tables become stacked rows.
- **Mobile:** one-column step; fixed bottom Study tray trigger; full-screen
  drawers/modals; action bar sticks above the browser safe area; no horizontal
  scrolling for core actions.
- **RTL assistant response:** assistant message bubbles, citations, and typing
  status can switch direction when the detected response language is Arabic;
  identifiers and code-like strings remain LTR within bidi-isolated spans.

## 7. Route and component plan

### 7.1 Frontend routes

Add or refactor toward:

- `frontend/app/TargetModelingWorkspace/page.tsx` — compatibility redirect or
  Study Hub entry.
- `frontend/app/TargetModelingWorkspace/[workspaceId]/layout.tsx` — shell,
  auth/ownership context, Study summary, WebSocket lifecycle.
- `frontend/app/TargetModelingWorkspace/[workspaceId]/page.tsx` — overview and
  targets.
- `.../[workspaceId]/plan/page.tsx`
- `.../[workspaceId]/data/page.tsx`
- `.../[workspaceId]/datasets/page.tsx`
- `.../[workspaceId]/training/page.tsx`
- `.../[workspaceId]/review/page.tsx`
- `.../[workspaceId]/deploy/page.tsx`
- `.../[workspaceId]/playground/page.tsx`
- `/studies` — historical Study Hub if a separate top-level route is desired;
  it may initially be rendered by the compatibility workspace route.

Public deployment routes should use opaque deployment identity:

- `/p/[deploymentId]` or `/deployments/[deploymentId]` as the security route;
- owner-provided username/slug is display/provenance metadata, not an
  authorization key;
- the server resolves the UUID and checks active/public status.

### 7.2 Components

Create domain components rather than one page monolith:

- `StudyWorkspaceShell`
- `StudySwitcher`
- `StudyTray`
- `StudyStepRail`
- `StudyHeader`
- `TargetSelectionTable`
- `CrossRunTargetDialog`
- `StudyNameEditor`
- `AiRecommendationPanel`
- `PlanDiffReview`
- `ScientificConstraintInspector`
- `CollectionTargetTable`
- `CollectionJobRow`
- `DatasetVersionReview`
- `TrainingScopeSelector`
- `TrainingRunTimeline`
- `ModelCandidateComparison`
- `ModelCardPanel`
- `ApprovalDialog`
- `DeploymentWizard`
- `PublicDeploymentPreview`
- `ArtifactDownloadMenu`
- `StudyAuditTimeline`
- `InAppConfirmDialog`
- `WebSocketStatusIndicator`

Use existing shared components from `frontend/components/ui` where their
semantics and focus behavior are suitable. Do not add custom div-based buttons
where a native button, dialog, checkbox, or navigation element is sufficient.

### 7.3 Target Intelligence changes kept in scope

Do not redesign its retrieval state flow. Make only these compatible changes:

- curated clickable examples configurable outside page logic;
- landing-page deterministic showcase with explicit click-to-fill and explicit
  search action;
- stronger visual hierarchy and contrast while preserving dark identity;
- target-card **Add to Study** action and cross-run Study dialog;
- result count/save controls and report-chat behavior already requested;
- preserve query-intent clarification and out-of-scope behavior.

## 8. State-machine definitions

### 8.1 Study lifecycle

```text
draft
  → planning
  → ready_for_collection
  → collecting
  → data_review
  → ready_for_training
  → training
  → candidate_review
  → ready_for_deployment
  → deploying
  → ready
  → archived → restore → previous active state
  → deleting → deleted

Any active state → failed
Any cancellable job state → cancelling → cancelled
```

Study transitions require server-side authorization and valid prerequisites.
Archiving is reversible for 30 days. Permanent deletion is a background job and
must write an audit event before deleting derived data.

### 8.2 Per-target collection job

```text
queued → validating → collecting → completed
                         ├→ failed → retrying → queued
                         └→ cancelling → cancelled
```

Each target has its own job and dataset version. A Study-level collection run
aggregates child jobs but does not erase their individual provenance.

### 8.3 Dataset version

```text
planned → collecting → collected → curating → curated
                                      → failed
curated → preparing → ready_for_training
                    └→ failed
ready_for_training → superseded
```

Dataset versions are immutable after `ready_for_training`. Editing a filter,
endpoint group, threshold, or curation policy creates a new version.

### 8.4 Training run and candidate

```text
queued → validating → featurizing → training → evaluating
       → ready_for_review → approved → deploying → deployed
                         ├→ rejected
                         ├→ failed → retrying → queued
                         └→ cancelled

deployed → disabled
```

For “both” architecture, separate child runs share a parent execution ID but
produce independent artifacts and metrics. No candidate can be approved unless
its dataset, plan version, target vocabulary, and artifact checksum are
available.

### 8.5 Public deployment

```text
draft → validating → active → disabled
                    └→ failed
active version → superseded by a new immutable version
```

The public route only serves `active` deployments with public visibility. The
owner can disable immediately. A new version never mutates an existing active
artifact in place.

## 9. Database and migration plan

### 9.1 Preserve existing table identity where practical

Do not rename `ti_workspaces` immediately. Treat it as the persisted Study
identity and change its user-facing label to Study. This keeps current foreign
keys and compatibility with the existing server package. Additive migrations
should introduce:

1. `ti_workspaces.archived_at`, `archive_expires_at`, `deleted_at`,
   `last_step`, `last_activity_at`, `original_question`, and `version`.
2. Remove the application assumption that one user has only one workspace;
   retain uniqueness only where needed for a generated default, not globally.
3. `ti_workspace_members(workspace_id, user_id, role, invited_by, accepted_at,
   created_at, revoked_at)` with roles owner/editor/reviewer/viewer/admin.
4. `ti_workspace_target_sources(workspace_target_id, run_id, report_id,
   source_snapshot_hash, added_by, decision, created_at)` for cross-run
   provenance and explicit add/new-study decisions.
5. `ti_collection_jobs(id, workspace_id, workspace_target_id, user_id,
   status, requested_config, progress_percent, record_count, error_code,
   error_message, idempotency_key, queued_at, started_at, completed_at,
   cancel_requested_at, attempt_count)`.
6. Extend `ti_training_datasets` with `content_sha256`, `parent_dataset_id`,
   `source_snapshot`, `endpoint_groups`, `feature_schema`, `immutable_at`,
   `superseded_at`, `curation_summary`, and `preparation_summary`. Preserve raw
   records only under the configured retention and storage policy.
7. Extend `ti_study_plan_versions` with `input_dossier_hash`, `provider_model`,
   `recommendation_hash`, `user_edit_hash`, `confirmed_at`, `confirmed_by`, and
   deterministic validation results.
8. Extend `ti_training_runs` with `parent_run_id`, `execution_scope`,
   `stage`, `stage_progress`, `configuration_snapshot`, `idempotency_key`, and
   `event_sequence`.
9. Extend `ti_model_artifacts` with `artifact_uuid`, `storage_key`,
   `content_sha256`, `manifest_json`, `model_profile`, `status`, `approved_at`,
   `approved_by`, `disabled_at`, and `download_policy`. Do not expose
   `artifact_path` to clients; retain it only as a transitional server field.
10. Add `ti_model_versions(model_id, version, artifact_id, dataset_id,
    plan_version_id, status, alias, created_at, superseded_at)` or implement
    equivalent version rows without mutating old artifact records.
11. Extend `ti_model_deployments` with `deployment_uuid`, `slug`,
    `display_name`, `description`, `visibility`, `public_prediction_enabled`,
    `public_download_enabled`, `target_scope`, `task_modes`, `active_version`,
    `disabled_at`, and `owner_user_id` compatibility fields.
12. Add `ti_prediction_usage(deployment_id, actor_user_id, anonymous_hash,
    request_id, row_count, created_at, outcome)` for public rate/usage limits.
13. Add `ti_job_events(job_id, sequence, event_type, public_payload,
    created_at)` with bounded retention for WebSocket replay and auditability.

### 9.2 RLS and authorization

- Study rows are visible to owners and accepted members only.
- Editor can edit targets/plans and start jobs; reviewer can inspect and approve
  candidates but cannot change scientific inputs; viewer is read-only.
- Deployment management is owner/admin/editor only, with approval/deployment
  actions separately auditable.
- Public deployment lookup exposes only active public metadata and prediction
  capability. It never joins private Study, source, dataset, or artifact rows
  directly for an anonymous client.
- Admin inspection uses a server-side audited route and does not weaken normal
  RLS policies for end users.
- All policies use UUID identity and `auth.uid()`; usernames are presentation
  fields only.

### 9.3 Migration ordering and rollback

Each migration must be idempotent and have a tested rollback note:

1. Add Study lifecycle/member/provenance columns and tables.
2. Add collection jobs and event tables.
3. Add immutable dataset/version columns.
4. Add model artifact manifest/checksum/version columns.
5. Add deployment visibility/public usage columns.
6. Add RLS policies and indexes.
7. Backfill existing rows with deterministic defaults and audit events.
8. Enable the new UI behind an admin feature flag.
9. Switch reads/writes to the new contracts.
10. Remove compatibility behavior only after one retention window and a verified
    rollback point.

Rollback disables the feature flag, stops new jobs, lets running jobs reach a
 safe boundary or cancels them, and restores reads to the old compatible API.
It does not delete historical rows or overwrite artifacts.

## 10. API and background-job contracts

### 10.1 Study APIs

```text
GET    /api/target-intelligence/workspaces
POST   /api/target-intelligence/workspaces
GET    /api/target-intelligence/workspaces/:id
PATCH  /api/target-intelligence/workspaces/:id
POST   /api/target-intelligence/workspaces/:id/archive
POST   /api/target-intelligence/workspaces/:id/restore
DELETE /api/target-intelligence/workspaces/:id

POST   /api/target-intelligence/workspaces/:id/targets
PATCH  /api/target-intelligence/workspaces/:id/targets/:targetId
DELETE /api/target-intelligence/workspaces/:id/targets/:targetId
POST   /api/target-intelligence/workspaces/:id/targets/resolve-cross-run
```

All mutation requests accept an `Idempotency-Key` and return a request ID. Add
target requests must include the saved report/run identity and a target snapshot
hash; the server verifies that the target exists in the source report.

### 10.2 Study-plan APIs

```text
GET    /api/target-intelligence/workspaces/:id/study-plan
POST   /api/target-intelligence/workspaces/:id/study-plan/recommend
POST   /api/target-intelligence/workspaces/:id/study-plan/validate
POST   /api/target-intelligence/workspaces/:id/study-plan/confirm
GET    /api/target-intelligence/workspaces/:id/study-plan/versions
```

The recommendation request accepts only server-resolved Study/target IDs. The
server builds the dossier, calls the provider, validates the response against
the schema, and stores provider/model/usage metadata without storing secrets or
unbounded prompts. The confirm endpoint stores the exact execution snapshot.

### 10.3 Collection and dataset APIs

```text
GET    /api/target-intelligence/workspaces/:id/collection-jobs
POST   /api/target-intelligence/workspaces/:id/collection-jobs
POST   /api/target-intelligence/workspaces/:id/collection-jobs/:jobId/cancel
POST   /api/target-intelligence/workspaces/:id/collection-jobs/:jobId/retry
GET    /api/target-intelligence/workspaces/:id/datasets
GET    /api/target-intelligence/workspaces/:id/datasets/:datasetId
POST   /api/target-intelligence/workspaces/:id/datasets/:datasetId/curate
POST   /api/target-intelligence/workspaces/:id/datasets/:datasetId/prepare
```

Collection start validates target eligibility, endpoint/unit policy, selected
scope, quota, and plan confirmation. It returns child job IDs immediately; the
browser never waits for collection in the request.

### 10.4 Training and candidate APIs

```text
GET    /api/target-intelligence/workspaces/:id/training-runs
POST   /api/target-intelligence/workspaces/:id/training-runs
GET    /api/target-intelligence/workspaces/:id/training-runs/:runId
POST   /api/target-intelligence/workspaces/:id/training-runs/:runId/cancel
POST   /api/target-intelligence/workspaces/:id/training-runs/:runId/retry
GET    /api/target-intelligence/workspaces/:id/artifacts
PATCH  /api/target-intelligence/workspaces/:id/artifacts/:artifactId/review
```

Training requests include dataset version IDs, plan version ID, execution scope,
task type, endpoint groups, model allowlist, and confirmed configuration hash.
The server rejects stale or edited configurations that do not match the
confirmed snapshot.

### 10.5 Deployment and public prediction APIs

```text
POST   /api/target-intelligence/workspaces/:id/deployments
GET    /api/target-intelligence/deployments
GET    /api/target-intelligence/deployments/:deploymentId
PATCH  /api/target-intelligence/deployments/:deploymentId
POST   /api/target-intelligence/deployments/:deploymentId/versions
POST   /api/target-intelligence/deployments/:deploymentId/disable
POST   /api/target-intelligence/deployments/:deploymentId/rollback
POST   /api/public/deployments/:deploymentId/predict
POST   /api/public/deployments/:deploymentId/bulk-predict
GET    /api/models/:artifactId/download
GET    /api/models/:artifactId/reproducibility-bundle
```

Owner downloads require authenticated authorization. Public downloads require
both active public deployment and owner-enabled public download. All public
prediction requests enforce row limits, SMILES length limits, per-IP/deployment
and global quotas, request IDs, and usage events.

### 10.6 WebSocket contract

Use a dedicated WebSocket-capable process or adapter on the existing VPS. The
current Waitress command is not itself a WebSocket contract. The implementation
must choose one of:

- migrate the backend serving process to a WebSocket-capable deployment while
  preserving Flask routes; or
- add a small same-host WebSocket gateway that authenticates with the same
  Supabase session/JWT and reads `ti_job_events`.

Proposed channel:

```text
WS /api/target-intelligence/workspaces/:id/events
```

Events are ordered by `sequence` and include `job_id`, `entity_type`, `status`,
`stage`, `progress_percent`, safe message, and timestamp. Never send provider
prompts, raw private literature, model paths, secrets, or internal stack traces.
The client sends `last_sequence` on reconnect. Polling remains a fallback when
the socket is unavailable.

### 10.7 Worker requirements

Keep the existing atomic Supabase claim pattern from
`workspace_training_jobs.py`, and extend it with:

- per-stage durable events;
- idempotent child jobs;
- safe process termination on cancellation;
- bounded retry policy that distinguishes provider, source, scientific, and
  artifact failures;
- immutable output write using temporary file plus atomic rename;
- checksum and manifest verification before status promotion;
- cleanup of abandoned temporary files;
- no network access for model inspection/inference worker;
- explicit max CPU, memory, wall-clock, file-size, and output-row limits.

## 11. AI and scientific contract

### 11.1 AI role

The AI may recommend:

- Study name;
- architecture and execution scope;
- task type;
- compatible endpoint groups;
- unit normalization and pActivity transformation when scientifically justified;
- classification threshold with resulting class balance;
- feature strategy;
- candidate model families;
- applicability-domain review plan;
- warnings, rationale, and missing information.

The AI may not invent records, citations, counts, target identities, metrics,
scientific compatibility, or runtime. The deterministic validator in
`backend/services/study_plan.py:42-151` remains the final authority.

### 11.2 Scientific gates

- Human/gene/pathway/phenotype input is accepted, but the execution target must
  resolve to a human protein identity or remain visibly unresolved.
- IC50, Ki, Kd, EC50, and other endpoint types remain separate unless a
  deterministic compatibility rule and explicit user confirmation exist.
- Units must be normalized before pooling.
- Regression and classification remain separate tasks and artifacts.
- A pooled model requires a frozen target vocabulary and rejects unknown target
  identities at prediction time.
- One-hot encoding is a categorical target-identity covariate, not the response.
- Scaffold-disjoint evaluation remains the default.
- Fewer than 50 usable activity rows triggers a strong warning; it does not
  silently discard the target.
- Classification displays endpoint, unit, threshold, positive/negative counts,
  and class balance before confirmation.
- Metrics and AD coverage are reported per target for pooled models.

### 11.3 Report assistant boundary

Keep the current report-chat scope and citation validation. The existing backend
implementation already mirrors Arabic/register in
`backend/services/report_chat.py:41-54` and restricts context through
`_context()` at lines 56-82. The redesign should not weaken that boundary.

## 12. Model artifact and deployment storage design

Use the current server filesystem as the first deployment backend with this
logical hierarchy, rooted outside the frontend web root:

```text
QSARIFY_MODEL_ARTIFACT_ROOT/
  users/<user_uuid>/
    studies/<workspace_uuid>/
      datasets/<dataset_uuid>/versions/<version>/
        dataset-manifest.json
        dataset.snapshot
      models/<model_uuid>/versions/<version>/
        model.pkl or model.joblib
        manifest.json
        checksum.sha256
        model-card.json
        feature-schema.json
      deployments/<deployment_uuid>/versions/<version>/
        deployment.json
        model-reference.json
```

Rules:

- `user_uuid`, `workspace_uuid`, `model_uuid`, and `deployment_uuid` are the
  security/identity keys. Username and slug are never filesystem authorization.
- Writes go to a random temporary sibling, fsync where supported, checksum, then
  atomic rename into the immutable version directory.
- The database stores `storage_key`, digest, byte size, and manifest metadata;
  API responses never expose an absolute filesystem path.
- Downloads stream through an authenticated endpoint after checking owner/member
  policy and artifact status.
- Public prediction loads only an active approved deployment version from a
  worker cache keyed by deployment UUID and checksum.
- Cleanup is a job that checks database references, retention, archive state,
  and deployment status before deleting files.
- Reproducibility bundles are opt-in and include source metadata, dataset
  manifest, plan version, model manifest, checksum, and citations; they do not
  include secrets or private files unless the owner explicitly owns and enables
  the bundle contents.

### 12.1 Isolated model worker

The worker/container must:

- accept only an allowlisted `.pkl`/`.joblib` input;
- verify size and SHA-256 before opening;
- run with a read-only input mount and separate output mount;
- have no network, no host filesystem access, and a non-root user;
- enforce CPU, memory, process, wall-clock, and output-row limits;
- inspect pipeline/task/feature/probability capabilities into a bounded JSON
  profile;
- require confirmation when metadata cannot be reliably detected;
- write audit events for inspection, prediction, failure, and deletion;
- never run in the Next.js or Flask web process.

## 13. Security threat model

| Threat | Current exposure | Required control |
|---|---|---|
| Cross-user Study IDOR | UUID/RLS foundation exists | Check session, membership, and RLS on every route; test forged IDs |
| Malicious PKL/joblib | Flask `joblib.load()` boundary exists | Isolated no-network worker, resource limits, checksum, audit |
| Path traversal | Workspace resolver constrains root | Store opaque UUID/storage keys; reject symlinks and absolute client paths |
| Public inference abuse | Authenticated deployment path exists | Per-IP/deployment/global limits, bounded batch, usage events, fail-closed config |
| Provider cost exhaustion | Search/chat limits exist | Separate plan/chat/search budgets, atomic counters, monthly alert thresholds |
| Prompt injection via evidence | Report chat labels report context untrusted | Keep system policy server-side; allowlist schema/citations; never treat evidence as instructions |
| SSRF from citations/URLs | Publisher URLs are provenance-only | Continue not fetching arbitrary publisher URLs; validate schemes and hosts |
| Private literature leakage | Storage bucket/RLS foundation exists | Owner-scoped paths, no public bucket, bounded extraction, redacted events |
| Model/data leakage in WebSocket | No socket yet | Public event schema only; no prompts, paths, raw records, or stack traces |
| Duplicate training/deployment | Atomic run claim exists | Idempotency keys, unique constraints, compare-and-swap status transitions |
| CSRF/session theft | Supabase cookie session | SameSite/Secure production cookies, origin checks, CSRF token for mutations |
| XSS from evidence/report text | Structured report is rendered | Escape text, safe links, rel=noopener/noreferrer, sanitize Markdown if added |
| Admin overreach | Admin settings/support routes exist | Audited read-only inspection; least privilege; no default impersonation |
| Retention failure | Retention settings exist | Scheduled archive/delete workers with audit records and recovery window |

Security acceptance requires no credentials, provider keys, service-role keys,
or private environment values in logs, client bundles, manifests, downloadable
artifacts, or public responses.

## 14. Accessibility requirements

Target WCAG 2.2 AA:

- semantic landmarks: `header`, `nav`, `main`, `aside`, `section`, and footer;
- one visible page heading and step heading per route;
- keyboard-operable Study switcher, step rail, dialogs, drawers, checkboxes,
  tables, and menus;
- visible `:focus-visible` indicators with sufficient contrast;
- focus moves into an opened dialog/drawer and returns to its trigger on close;
- no native browser confirmations; all confirmations are accessible in-app
  dialogs with labelled destructive actions;
- `aria-current="step"`, `aria-describedby`, `aria-invalid`, and live regions
  for job progress and errors;
- progress is communicated in text, not only color or animation;
- minimum 44px hit targets for primary actions;
- reduced-motion mode disables decorative motion but preserves state changes;
- tables have headers, row labels, and mobile stacked equivalents;
- chart/metric values have text alternatives;
- assistant Arabic responses can use `dir="rtl"` while scientific identifiers
  use bidi isolation and remain copyable;
- all loading, empty, unavailable, retry, cancelled, and failed states are
  announced without stealing focus.

## 15. Performance and reliability requirements

- Replace the four-request workspace waterfall with one summary endpoint plus
  lazy step data where appropriate.
- Keep step route JavaScript split by wizard step; do not load training charts,
  upload inspection, or public prediction code on the Study overview.
- WebSocket first for job updates, polling fallback with exponential backoff.
- Initial Study overview target: useful shell visible within 2 seconds on a warm
  connection; no blocking call to an LLM for page navigation.
- AI plan generation should be an explicit asynchronous action with a timeout
  and controlled provider fallback.
- Collection/training request handlers return quickly after durable enqueue;
  no browser request should own a long-running job.
- Per-user concurrent-job and batch limits are enforced server-side.
- Use bounded text, evidence, dataset, artifact, and event payload sizes.
- Store event sequences compactly and prune them by retention policy.
- Preserve the current VPS volume model but monitor disk space, worker health,
  queue age, failed-job rate, provider budget, and public inference volume.

## 16. Migration and compatibility strategy

### Phase 0 — freeze and observe

- Add `TARGET_MODELING_WORKSPACE_V2` admin feature flag.
- Freeze current API response shapes with contract fixtures.
- Record current table counts, artifact references, and active deployments.
- Do not change AD Predict, ModelBench, or `/DataCollection` behavior.

### Phase 1 — additive schema and contracts

- Apply the ordered migrations from Section 9 in staging first.
- Add compatibility adapters so old workspace endpoints map to Study UUIDs.
- Backfill `original_question`, `last_step`, hashes, and lifecycle defaults.
- Keep old `artifact_path` readable only by the server during transition.

### Phase 2 — Study Hub and shell

- Implement multiple Studies, archive/restore/delete, members/roles, Study
  tray, shell, step rail, and route compatibility.
- Migrate target add/remove into the new ownership/cross-run flow.

### Phase 3 — plan and data collection

- Implement plan dossier/version/diff/confirmation.
- Move collection into per-target durable jobs inside the Study Workspace.
- Keep `/DataCollection` available for existing links until parity is proven.

### Phase 4 — dataset, training, and WebSockets

- Implement dataset review/versioning and separate/pooled/both execution.
- Add WebSocket event gateway and polling fallback.
- Move cancellation/retry into in-app dialogs and durable run contracts.

### Phase 5 — model registry, isolated worker, and deployment

- Migrate artifacts to UUID storage keys/manifests/checksums.
- Add isolated PKL/joblib inspection/inference worker.
- Add candidate review, immutable model versions, public unlisted deployment,
  usage limits, owner/admin controls, and public prediction.

### Phase 6 — cutover and rollback proof

- Run authenticated and public shadow tests against fixtures.
- Enable V2 for the owner/admin cohort, then selected users.
- Monitor job failures, storage, quotas, WebSocket reconnects, and support logs.
- Keep compatibility routes until one complete archive/retention window passes.
- Roll back via feature flag and compatibility adapters if any gate fails.

## 17. Unit, integration, and E2E test plan

### 17.1 Unit tests

- Study lifecycle transition guards and archive-expiry calculation.
- Membership role permissions.
- Cross-run target decision and snapshot hashing.
- Endpoint/unit compatibility and pActivity confirmation.
- Separate/pooled/both plan validation.
- One-hot eligibility and frozen vocabulary.
- Classification threshold/class-balance calculation.
- Dataset deduplication/curation summaries.
- Scaffold-disjoint split determinism.
- Model profile detection and unknown metadata handling.
- Artifact path/storage-key traversal rejection.
- Atomic write/checksum verification.
- Public slug/display metadata normalization.
- Quota and idempotency behavior.

### 17.2 Integration tests

- RLS for owner/editor/reviewer/viewer/admin and cross-user denial.
- Cross-run target add/new Study decision.
- Study archive/restore/delete cascade and 30/180-day retention policy.
- Plan version persistence and confirmation snapshot.
- Per-target collection job persistence, retry, cancellation, and duplicate
  worker claims.
- Dataset version immutability and supersession.
- Separate and pooled training artifacts with target vocabulary.
- Candidate approval and deployment version creation.
- Isolated worker rejects malicious/corrupt/oversized artifacts.
- Owner download versus public download policy.
- Public inference rate limits, usage logging, unknown target rejection, and
  disabled deployment behavior.
- WebSocket authorization, event ordering, reconnect replay, and fallback poll.

### 17.3 Playwright E2E journeys

Use behavior-based selectors (`getByRole`, `getByLabel`, stable
`data-testid`), deterministic fixtures, and no fixed sleeps.

1. Guest opens Target Intelligence, clicks a curated example, and explicitly
   starts a search; landing showcase never calls live APIs automatically.
2. Authenticated user adds one target to a new Study, edits the AI-suggested
   name, reloads, and sees the historical Study.
3. User adds a target from another report and chooses current Study versus new
   Study.
4. User edits the plan, sees recommendation/user diff, and cannot continue
   without confirmation.
5. User selects all eligible targets, collects data, observes per-target
   WebSocket progress, retries one failure, and sees persistent dataset counts.
6. User reviews curation/preparation exclusions and creates a new dataset
   version after changing a threshold.
7. User trains separate, pooled, and both architectures with explicit in-app
   confirmation; no browser-native dialogs appear.
8. User cancels and retries a run after editing retry configuration.
9. User compares candidates, approves one, deploys it, disables it, and rolls
   back to a prior immutable version.
10. Guest opens an unlisted deployment, predicts single and bulk compounds, sees
    limitations, hits rate limits, and cannot change the model or metadata.
11. Owner downloads model/manifest and optional reproducibility bundle according
    to policy; public download is denied unless explicitly enabled.
12. Mobile, tablet, desktop, keyboard-only, reduced-motion, and Arabic chat
    flows pass.

The existing `e2e-tests` suite should be normalized to the current `.venv`
layout and split into stable smoke, authenticated Study, public deployment,
security, and visual/accessibility projects. Generated Playwright reports and
credentials remain excluded from source packages.

## 18. Visual and responsive QA plan

Capture approved baselines for:

- Study Hub empty, one Study, many Studies, archived Study, and permission
  denied states;
- every wizard step in empty, loading, active, complete, warning, failed, and
  retry states;
- AI recommendation versus edited plan diff;
- collection table with mixed per-target statuses;
- dataset review and candidate comparison;
- deployment wizard and public prediction page;
- Study tray collapsed/open and report chat collapsed/open without collision;
- 1440px desktop, 1024px tablet, 768px tablet, 390px mobile, and 320px
  constrained width;
- keyboard focus, high contrast, reduced motion, and Arabic assistant RTL.

The visual review must check hierarchy, whitespace, contrast, density, sticky
action placement, scroll ownership, text wrapping, long scientific identifiers,
error banners, and footer interaction. The Study tray and chat must remain
viewport-docked and must not be clipped by the page content or footer.

## 19. Acceptance criteria

### Product

- Multiple historical Studies can be created, loaded, archived, restored, and
  permanently deleted according to retention rules.
- A target can be added to a new or existing Study with explicit cross-run
  handling and preserved report/question/source provenance.
- Study tray is reachable across routes and never depends on footer position.
- Only the current wizard step has primary focus; completed steps are summarized
  and revisitable through back navigation.
- All confirmations are in-app styled dialogs; no `alert`, `confirm`, or
  `prompt` remains in the redesigned workflow.
- Data collection happens inside the Study Workspace with per-target durable
  progress and retry/cancel behavior.
- No separate “save dataset to Study” action is required.
- Separate, pooled, and both modeling choices are explicit and scientifically
  validated.
- Candidate review, approval, immutable versioning, deployment, disable, and
  rollback are available in-app.
- Public deployment supports guest single/bulk prediction with owner-controlled
  metadata, visibility, and optional public artifact download.

### Scientific

- AI recommendation is clearly advisory and never overrides deterministic rules.
- Incompatible endpoints/units cannot be silently pooled.
- One-hot identity is offered only for eligible pooled multi-target studies and
  its scientific reason is visible.
- Classification thresholds show auditable class counts.
- Dataset/model/deployment outputs preserve target, endpoint, unit, source,
  plan, and version provenance.
- Unknown pooled target identities are rejected at prediction.
- Low-data targets remain visible with a clear warning and user decision.

### Security

- Cross-user access, public visibility, artifact download, and admin inspection
  are tested with deny cases.
- Uploaded PKL/joblib content is never deserialized in the web process.
- Public inference is rate-limited, usage-tracked, bounded, and cost-protected.
- No secret or absolute filesystem path is present in client responses/logs.
- RLS, audit events, idempotency, retention, and cleanup are verified.

### Quality

- Backend unit/integration suite passes.
- Frontend lint, TypeScript, production build, Playwright critical journeys,
  accessibility scans, and visual baselines pass.
- WebSocket reconnect and polling fallback pass.
- Scientific benchmark cases remain marked pending expert review until curated;
  no unsupported scientific validation claim is made.

## 20. External dependencies and genuine blockers

1. **WebSocket serving:** current Waitress/W​​SGI deployment needs either a
   WebSocket-capable server transition or a same-host gateway.
2. **Production artifact isolation:** Docker is present, but the isolated model
   worker, network policy, resource limits, and host-volume permissions need
   explicit deployment validation.
3. **Scientific benchmark:** the repository contains starter cases, but they
   are `starter_pending_expert_review`; an expert-reviewed gold set is needed
   before claiming scientific benchmark success.
4. **Storage capacity/backup:** the VPS filesystem is the selected first backend,
   so disk monitoring, backup, and artifact cleanup are operational requirements.
5. **Supabase migration state:** the user stated production is running the
   current migrations, but migration execution and schema verification must be
   performed later in the target environment, not during this audit.
6. **Provider budget:** OpenRouter/Gemini routing and budget alerts must be
   configured and tested without printing provider keys or relying on a single
   browser request.
7. **Manual deployment:** package-based deployment means the final package,
   checksum, migration order, env template, rollback checklist, and smoke suite
   must be handed off together.

## 21. Ordered implementation phases

### P0 — contracts, safety, and feature flag

**Implementation status: complete locally on 2026-09-13; production migration
not applied.** Evidence: `P0_ARCHITECTURE_NFR_READINESS.md`.

Freeze API/schema contracts, add lifecycle enums, define roles, implement
security test fixtures, define isolated-worker protocol, choose WebSocket
serving strategy, and add `TARGET_MODELING_WORKSPACE_V2`.

**Gate:** contract/RLS/security tests pass; no code path enables untrusted
deserialization in Flask.

### P1 — Study Hub and shell

**Implementation status: local P1 foundation complete; authenticated E2E and
production rollout gates remain open.** Evidence:
`P0_ARCHITECTURE_NFR_READINESS.md`.

Implement multiple Studies, archive/restore/delete, members, Study tray, route
compatibility, shell, step rail, overview, target selection, and cross-run
decision dialog.

**Gate:** create/add/remove/reload/archive/restore and role tests pass on all
responsive viewports.

### P2 — AI plan review

**Implementation status: local contract/editor slice complete; provider-backed
and authenticated E2E release gates remain open.** Evidence:
`P0_ARCHITECTURE_NFR_READINESS.md`.

Implement server-built dossier, structured plan versions, recommendation/editor
UI, scientific constraint inspector, before/after diff, confirmation snapshot,
and user-edit persistence.

**Gate:** endpoint/unit, one-hot, task, threshold, and stale-plan tests pass.

### P3 — integrated collection and dataset review

**Implementation status: per-target collection foundation complete; live
provider, dataset-review, and authenticated E2E gates remain open.** Evidence:
`P0_ARCHITECTURE_NFR_READINESS.md`.

Implement per-target collection jobs, WebSocket events plus fallback polling,
retry/cancel, dataset versions, curation/preparation summaries, and dataset
review UI inside the Study Workspace.

**Gate:** real fixture collection, mixed job states, immutable dataset versions,
and reconnect tests pass.

### P4 — training and candidate review

**Implementation status: local training/review slice complete on 2026-09-13;
production migration and authenticated E2E gates remain open.** Evidence:
`P0_ARCHITECTURE_NFR_READINESS.md`.

Implement separate/pooled/both execution, durable parent/child runs, isolated
feature/training worker boundaries, cancellation/retry, candidate comparison,
model cards, and in-app confirmations.

**Gate:** deterministic fixture training and candidate approval tests pass;
no native browser dialogs remain.

### P5 — registry, isolated model worker, and deployment

**Implementation status: local registry/worker/public-route slice complete on
2026-09-13; production secret configuration and authenticated/public E2E gates
remain open.** Evidence: `P0_ARCHITECTURE_NFR_READINESS.md`.

Implement UUID artifact storage, manifests/checksums, model profile inspection,
owner/admin downloads, immutable model/deployment versions, public unlisted
routes, public prediction limits, usage tracking, disable, and rollback.

**Gate:** malicious artifact, public inference, ownership, download policy, and
rollback E2E tests pass.

### P6 — visual/accessibility/operational hardening

Complete visual baselines, WCAG 2.2 AA checks, browser matrix, RTL assistant
response, monitoring, disk/backup checks, quota alerts, archive cleanup, manual
deployment package, and rollback rehearsal.

**Gate:** release checklist is green or every open limitation is explicitly
recorded.

## 22. Research basis and design adaptations

The plan adapts established experiment-tracking patterns without importing a
new platform into QSARify:

- W&B Artifacts model datasets and trained models as versioned inputs/outputs of
  runs and preserve lineage; QSARify should apply the same lineage principle to
  dataset versions, training runs, model artifacts, and deployments while
  keeping storage on the current VPS.
- MLflow’s current registry guidance favors immutable model versions plus tags
  and aliases rather than inflexible environment stages; QSARify should use
  immutable versions with explicit `approved`, `deployed`, `disabled`, and
  deployment-version records rather than mutating a single model row.
- RDKit’s official documentation distinguishes fingerprints, molecular
  similarity, and descriptor calculation; QSARify should record the exact
  fingerprint/descriptor profile in the dataset and model manifest rather than
  guessing it during prediction.

Sources:

- [W&B Artifacts overview](https://docs.wandb.ai/models/artifacts)
- [W&B artifact versioning](https://docs.wandb.ai/models/artifacts/create-a-new-artifact-version)
- [W&B Registry overview](https://docs.wandb.ai/guides/core/registry/model-registry/link-model-version/)
- [MLflow Model Registry workflows](https://mlflow.org/docs/latest/ml/model-registry/workflow)
- [RDKit fingerprinting and descriptors](https://www.rdkit.org/docs/GettingStartedInPython.html)

## 23. Audit conclusion

The existing repository contains a credible beta foundation for scientific
retrieval, structured AI planning, ChEMBL curation, durable training, and
authenticated deployment. It is not yet the requested production Study
Workspace. The correct implementation strategy is an additive migration to a
Study shell and resumable wizard, retaining the existing scientific validators
and server package compatibility while closing the missing project history,
integrated collection, immutable registry, public deployment, WebSocket,
isolated-model, accessibility, and release-gate boundaries.

The next action is implementation of P0 only after this plan is accepted. No
feature should be described as fully implemented until the acceptance gates and
scientific review boundaries above are satisfied. Section 24 maps the available
skills to that implementation sequence.

## 24. Skill loading and execution map

### 24.1 Skill-use protocol

Skills are execution gates, not a reason to load every available package into
every turn.

1. At the start of a phase, load the mandatory skills listed for that phase and
   read each selected `SKILL.md` completely before taking phase actions.
2. Announce the selected skills and the action they govern in the working
   update.
3. Load conditional skills only when their trigger is reached—for example,
   `agent-browser` for live browser checks, `impeccable` for frontend visual
   work, and `caveman:migration` for schema/storage transitions.
4. Keep the current repository and this plan as the source of truth. Skill
   guidance cannot override the product decisions, scientific constraints, or
   security boundaries in this document.
5. Every phase ends with the verification gate in the matrix. Do not advance
   because a skill was loaded; advance only because its required evidence was
   produced.
6. If a skill is unavailable or its instructions cannot be read, record the
   exact blocker and use the closest available fallback rather than claiming
   that the skill was applied.

### 24.2 Canonical phase-to-skill matrix

| Phase | Mandatory skills to load before work | Conditional/supporting skills | Skill-owned outputs and gate |
|---|---|---|---|
| P0 — contracts, safety, feature flag | `graphify-windows`, `bmad-create-architecture`, `bmad-technical-research`, `bmad-testarch-nfr`, `bmad-check-implementation-readiness` | `bmad-document-project`, `bmad-review-adversarial-general`, `bmad-review-edge-case-hunter`, `bmad-agent-tech-writer`, `caveman:migration` | Architecture/evidence map, threat and NFR contract, migration boundaries, API/schema decisions. Gate: contract, RLS, storage-safety, and readiness checks pass. |
| P1 — Study Hub and shell | `bmad-create-ux-design`, `agent-ux-architect`, `impeccable`, `web-accessibility`, `vercel-react-best-practices`, `bmad-quick-dev` | `web-design-guidelines`, `bmad-create-story`, `bmad-qa-generate-e2e-tests`, `agent-browser` | Approved shell/wizard UX, accessible component contract, responsive behavior, route/component implementation, initial E2E journeys. Gate: create/add/remove/reload/archive/restore and role flows pass on desktop/tablet/mobile. |
| P2 — AI plan review | `bmad-quick-dev`, `bmad-testarch-atdd`, `bmad-review-edge-case-hunter`, `bmad-code-review` | `bmad-agent-architect`, `bmad-agent-dev`, `bmad-agent-analyst`, `bmad-domain-research`, `bmad-agent-tech-writer` | Dossier/schema/version contracts, deterministic validators, editable recommendation UI, diff/confirmation flow, tests for stale and incompatible plans. Gate: provider output cannot bypass deterministic validation. |
| P3 — integrated collection and dataset review | `bmad-quick-dev`, `caveman:migration`, `e2e-testing-patterns`, `bmad-testarch-automate`, `bmad-review-edge-case-hunter` | `agent-browser`, `bmad-testarch-atdd`, `bmad-tea`, `bmad-code-review` | Per-target job lifecycle, immutable dataset versions, WebSocket event contract, retry/cancel behavior, collection/dataset E2E coverage. Gate: mixed job states, reconnect/fallback, version immutability, and owner isolation pass. |
| P4 — training and candidate review | `bmad-quick-dev`, `bmad-tea`, `bmad-testarch-atdd`, `bmad-testarch-automate`, `e2e-testing-patterns`, `bmad-code-review` | `bmad-review-adversarial-general`, `bmad-review-edge-case-hunter`, `bmad-testarch-nfr`, `agent-browser`, `caveman:surgical-patch` | Separate/pooled/both execution, isolated worker boundary, metrics/model-card review, in-app confirmations, cancellation/retry tests. Gate: deterministic fixture training and candidate approval pass with no native dialogs. |
| P5 — registry, isolated model worker, deployment | `bmad-quick-dev`, `caveman:migration`, `bmad-testarch-nfr`, `bmad-review-adversarial-general`, `bmad-review-edge-case-hunter`, `e2e-testing-patterns` | `bmad-tea`, `bmad-testarch-automate`, `agent-browser`, `bmad-code-review`, `caveman:safe-refactor` | UUID artifact storage, checksums/manifests, isolated PKL/joblib worker, immutable versions, public deployment, download/rate policies, disable/rollback. Gate: malicious artifact, IDOR, public inference, download policy, and rollback tests pass. |
| P6 — visual, accessibility, operational hardening | `impeccable`, `web-accessibility`, `web-design-guidelines`, `vercel-react-best-practices`, `agent-browser`, `bmad-testarch-ci`, `bmad-testarch-trace`, `bmad-check-implementation-readiness` | `bmad-checkpoint-preview`, `bmad-testarch-nfr`, `bmad-sprint-status`, `bmad-retrospective`, `bmad-code-review` | Visual/responsive baselines, WCAG evidence, browser matrix, CI gates, traceability matrix, release/rollback rehearsal. Gate: release checklist is green or every remaining limitation is recorded. |

### 24.3 Task-level mapping

#### Repository and architecture audit

- `graphify-windows`: query the existing project graph first; refresh it after
  route, schema, or worker changes. Record node/edge/community counts and
  extraction warnings.
- `bmad-document-project`: use only if the current architecture evidence is
  insufficient for the implementation team; produce a source-grounded project
  context artifact, not a speculative summary.
- `bmad-create-architecture`: turn the audit findings into component, API,
  storage, worker, and deployment decisions before P0 implementation.
- `bmad-technical-research`: evaluate WebSocket serving under the current VPS,
  isolated model execution, and comparable registry patterns.
- `bmad-agent-tech-writer`: maintain API contracts, migration notes, model-card
  requirements, and deployment/rollback instructions.

#### Product decomposition and implementation sequencing

- `bmad-create-epics-and-stories`: convert P0–P6 into implementation epics and
  dependency-ordered stories after this plan is accepted.
- `bmad-create-story`: create one context-filled story before each substantial
  slice, with exact acceptance criteria and repository references.
- `bmad-sprint-planning`: order stories against the current VPS-first release
  goal and keep P0 safety work ahead of public deployment.
- `bmad-quick-dev`: implement small, bounded stories following the repository’s
  existing architecture; use it only after the relevant design/contract skill
  has established the boundary.
- `bmad-dev-story`: execute a prepared story when a story file exists and its
  acceptance criteria are complete.
- `caveman:cavecrew` or `cavecrew`: optional delegation router when a task is
  large enough to split into investigator, builder, or reviewer work. It is
  not a substitute for the main agent reading the selected skill instructions.

#### Frontend UX, visual system, and interaction design

- `agent-ux-architect`: use for the information architecture, Study shell,
  wizard hierarchy, navigation, responsive layout, and cognitive-load review.
- `bmad-create-ux-design`: formalize the UX flows, states, wireframes, content
  hierarchy, and responsive interaction contracts before implementation.
- `impeccable`: use on every redesigned Study Workspace surface and on the
  limited Target Intelligence UI changes. Audit contrast, density, spacing,
  empty/error/loading states, motion, and consistency with QSARify’s dark
  identity. Do not use it to redesign AD Predict or ModelBench.
- `web-design-guidelines`: perform a read-only interface review after each
  meaningful UI slice and before visual sign-off.
- `web-accessibility`: implement and verify semantic HTML, keyboard/focus
  behavior, dialogs/drawers, live job status, reduced motion, and Arabic chat
  direction.
- `vercel-react-best-practices`: apply to Next.js route boundaries, data
  fetching, Suspense/loading patterns, bundle splitting, and client/server
  ownership while splitting the current monolith.
- `agent-browser`: use only for live browser interaction, responsive inspection,
  and user-behavior checks; keep selectors behavior-based and never use it to
  bypass auth or security boundaries.

#### Scientific planning and data workflow

- `bmad-domain-research`: use when a scientific default needs domain validation,
  such as endpoint compatibility, activity thresholds, target identity, or
  applicability-domain interpretation. Record sources and distinguish evidence
  from inference.
- `bmad-technical-research`: use for QSAR pipeline, registry, worker, and
  WebSocket technology decisions; prefer primary technical documentation.
- `bmad-review-edge-case-hunter`: walk every scientific branch—unresolved
  target, incompatible endpoint, mixed units, sparse target, unknown pooled
  identity, missing schema, failed collection, and stale plan.
- `bmad-review-adversarial-general`: challenge assumptions around “AI
  recommendation,” automated training, public prediction, and scientific
  readiness before release.
- `caveman:migration`: use for additive Supabase migrations, dataset/model
  storage transitions, compatibility adapters, and rollback proof. No destructive
  migration is accepted without a backup and verified rollback path.

#### Security and operations

- `bmad-testarch-nfr`: define measurable security, reliability, latency,
  storage, quota, and observability requirements for the VPS-first release.
- `bmad-review-adversarial-general`: perform abuse and threat review for IDOR,
  public endpoints, prompt injection, file uploads, pickle/joblib execution,
  quota exhaustion, and admin access.
- `bmad-review-edge-case-hunter`: verify lifecycle and failure boundaries,
  including worker crashes, reconnects, retries, cancellation, archive expiry,
  deletion retention, and artifact cleanup.
- `caveman:surgical-patch`: use when closing a narrow security or regression
  defect where the smallest responsible edit is safer than a refactor.
- `caveman:safe-refactor`: use when extracting the current monolithic page or
  moving storage/worker ownership while preserving behavior; bracket the change
  with verification.
- `bmad-checkpoint-preview`: use before enabling the new Study Workspace for a
  wider cohort; surface the high-risk flows for human review.

#### Testing and release quality

- `bmad-tea`: define the quality strategy, test pyramid, fixtures, deterministic
  scientific cases, and release gates for the workflow.
- `bmad-testarch-atdd`: write failing acceptance tests before implementing each
  critical contract, especially ownership, plan confirmation, dataset
  immutability, isolated model loading, and public prediction.
- `bmad-testarch-automate`: expand unit/integration/E2E automation around the
  existing backend suite and Playwright suite.
- `bmad-qa-generate-e2e-tests`: generate user-journey tests for the Study shell,
  wizard, WebSockets, deployment, and public inference after routes stabilize.
- `e2e-testing-patterns`: enforce independent Playwright tests, deterministic
  fixtures, behavior selectors, condition-based waiting, network mocking where
  appropriate, and focused critical journeys.
- `agent-browser`: run the live smoke and responsive checks against the local
  VPS-style stack after automated tests pass.
- `bmad-testarch-ci`: add CI quality gates for lint, TypeScript, backend tests,
  schema/migration checks, security tests, Playwright critical journeys, and
  visual/a11y checks.
- `bmad-testarch-trace`: maintain requirement → story → test → evidence
  traceability; do not mark a requirement complete from implementation alone.
- `bmad-code-review`: review every phase diff using independent bug, edge-case,
  and acceptance perspectives before promotion.
- `bmad-check-implementation-readiness`: run before each phase handoff and
  before production packaging to confirm that UX, architecture, stories, tests,
  migrations, and rollback evidence agree.

### 24.4 Skills intentionally out of scope for this plan

The following available skills are not part of the Target Modeling Workspace
implementation unless the user explicitly expands scope: image/video/media
skills, Canva, presentations/slideshows, spreadsheets, DOCX/PDF authoring,
game-development skills, Azure model deployment/fine-tuning skills, and
unrelated external-app connectors. `openai-docs` is only needed if the scope
later changes to an OpenAI product/API decision; OpenRouter routing is handled
as an application/provider contract in this plan.

### 24.5 Phase handoff checklist

Before moving from one phase to the next, the implementation lead must attach:

- the selected skill names and confirmation that their instructions were read;
- changed files and exact test/route/schema references;
- acceptance evidence for the phase gate;
- unresolved risks and whether they block the next phase;
- migration/rollback status if persistence or artifact storage changed;
- security and accessibility evidence for user-facing changes;
- Graphify refresh status when source relationships changed;
- a clean package/deployment note only when the release gate is actually met.
