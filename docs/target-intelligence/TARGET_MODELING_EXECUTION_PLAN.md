# Target Modeling Workspace — Execution Plan

Status: Ready for implementation and staged verification  
Date: 2026-09-12  
Parent plan: `TARGET_MODELING_WORKSPACE_PLAN.md`

## 1. Outcome

Build a guided Target Modeling Workspace that turns one or more selected
targets into a reproducible QSAR study. The user can ask AI for a recommended
study design, review and edit it, collect real ChEMBL data, curate and prepare
datasets, train separate and/or pooled models, evaluate them, approve a model,
deploy it to Model Playground, and run single or bulk prediction.

AI is advisory. It may recommend settings and explain them, but it may never
silently collect data, train, deploy, change permissions, or bypass scientific
validation.

## 2. Decisions to implement

### 2.1 Modeling scope

The user chooses one of:

- Separate target-specific models.
- One pooled multi-target model.
- Both, for a direct comparison.
- AI recommendation, followed by an explicit user confirmation.

If the user chooses both, the system runs the same compatible endpoint groups
through both architectures and compares them. It does not merge incompatible
data merely to make the comparison possible.

### 2.2 One-hot target identity

Offer one-hot encoding only for a pooled study containing more than one target.
Do not apply it to a single-target model, and never use it to encode the
biological response.

The UI must explain:

> Target identity is categorical, not numeric. One-hot encoding lets one pooled
> model learn target-specific offsets without treating target IDs as ordered
> numbers. It does not make incompatible endpoints or weak target data
> scientifically compatible.

The AI may recommend it, but the user can turn it off. The backend rejects a
pooled multi-target run if target identity is omitted unless the user has
explicitly selected a supported alternative representation.

### 2.3 Task and endpoint defaults

- Recommend regression first when continuous, compatible potency data are
  available.
- Recommend classification only when an explicit endpoint/unit threshold can
  be justified and audited.
- Keep IC50, Ki, Kd, EC50, and other endpoint types separate by default.
- Normalize units before comparison or pooling.
- Do not treat Ki as IC50 or invent conversions.
- A classification threshold must show endpoint, unit, rule, positive/negative
  counts, and the resulting class balance before confirmation.
- Per-target thresholds are allowed only when the rationale and resulting
  class balance are visible; otherwise use one shared threshold or recommend
  separate models.

### 2.4 Model recommendation policy

The AI recommends a small, auditable candidate set. The initial comparison is:

- Linear/logistic baseline.
- Random Forest.
- ExtraTrees.
- Gradient Boosting or HistGradientBoosting.
- XGBoost only when installed and explicitly available.
- SVM/SVR for small or medium datasets when scaling is configured.
- Neural network only as an opt-in candidate when the dataset size and feature
  coverage justify it.

Ensembles and automated hyperparameter search are deferred until benchmark
evidence demonstrates benefit. The user can select candidates manually.

### 2.5 Scientific default for splitting and AD

- Use scaffold-disjoint train/test evaluation as the default.
- Keep target identity and endpoint grouping in the split audit.
- Report per-target counts and pooled dominance warnings.
- Compute applicability-domain coverage and display it beside model metrics.
- Never call a model validated merely because an LLM recommended it.

## 3. User experience plan

### Stage A — Add targets

1. Add `Add to QSAR Study List` to every ranked target card.
2. Store a snapshot of identity, evidence, scores, ChEMBL mapping, counts, and
   report provenance.
3. Show `Added to study list` with remove support.
4. Do not collect data at this point.

### Stage B — Study List / Workspace

Show a versioned workspace containing:

- Selected targets and target count.
- UniProt/ChEMBL IDs and aliases.
- Literature and ChEMBL readiness.
- Endpoint/unit availability.
- Record counts per target and endpoint.
- Missing-data warnings.
- Separate and pooled readiness indicators.

The workspace must clearly distinguish:

- What the source data actually contain.
- What AI recommends.
- What the user selected.
- What has already been executed.

### Stage C — AI recommendation

Send a structured target dossier to the provider, including only the selected
targets and report evidence. The dossier contains identity, evidence IDs,
ChEMBL counts by endpoint/unit, missing-data summaries, and project limits.

Render the result as an editable `AI recommendation — review before execution`
panel. Each recommended setting must show:

- Recommended value.
- Short scientific reason.
- Confidence and limitations.
- Editable control.
- Validation state after edits.

Required controls:

- Architecture: separate, pooled, both, or user choice.
- Task: regression, classification, or both.
- Endpoint groups and unit normalization.
- Activity transformation.
- Classification threshold(s).
- Target identity encoding.
- Feature strategy.
- Candidate models.
- Split strategy.
- Class balancing.
- Applicability-domain method.

### Stage D — Confirmation and execution

Before execution, show a summary and require confirmation. The confirmation
must state that it starts real ChEMBL collection, curation, dataset creation,
and training.

Execution is asynchronous and shows a live stage line:

1. Validating targets and endpoint compatibility.
2. Collecting ChEMBL activity records.
3. Standardizing and deduplicating compounds.
4. Building task-specific datasets.
5. Computing fingerprints, descriptors, and scaffolds.
6. Running scaffold-disjoint splits.
7. Training candidate models.
8. Computing metrics and applicability-domain coverage.
9. Writing model cards and reproducible artifacts.

The user can inspect logs, cancel between stages, and retry a failed run with a
new run ID and preserved provenance.

### Stage E — Evaluation and deployment

Show separate and pooled results side by side where both were run:

- Record counts per target.
- Endpoint/unit and transformation.
- Train/test/scaffold counts.
- Classification balance when relevant.
- Regression or classification metrics.
- Applicability-domain coverage.
- Warnings and limitations.
- AI recommendation versus actual selected settings.

The user must approve a specific artifact before deployment. Deployment creates
a versioned registry entry and makes the model available in Model Playground.
The user can deactivate or roll back a deployment. Deployment never replaces a
previous version without an explicit action.

## 4. Backend implementation work

### 4.1 Contracts and validation

- Define the study-plan JSON schema and version it.
- Validate endpoint compatibility, units, transformations, model names,
  thresholds, split strategy, and target vocabulary deterministically.
- Reject unknown targets and missing provenance.
- Store the original AI plan, edited plan, and approved execution plan.

### 4.2 Data and provenance

- Persist workspace, selected-target snapshots, plan versions, dataset versions,
  curation summaries, preparation summaries, training runs, artifacts, model
  cards, and deployments.
- Preserve raw collected rows and exclusions; derived tables are versioned.
- Link every dataset/model/deployment to the exact plan and target snapshot.

### 4.3 Collection, curation, and preparation

- Use the existing authenticated ChEMBL collection path.
- Persist endpoint/unit/assay/target provenance for each activity row.
- Standardize structures with RDKit and fail closed on invalid structures.
- Deduplicate activity records deterministically.
- Compute Morgan fingerprints, physicochemical descriptors, and scaffolds.
- Generate separate regression/classification datasets only from compatible
  records.
- Add target identity and freeze its vocabulary for pooled datasets.

### 4.4 Training and jobs

- Queue a durable training run after explicit confirmation.
- Claim runs atomically so two workers cannot train the same run.
- Check cancellation between stages.
- Support bounded retries and terminal failure states.
- Produce model artifacts, metrics, AD summaries, model cards, and audit events.
- Never return model binaries or provider secrets in an unprotected API path.

### 4.5 Deployment and prediction

- Require an approved artifact and a second deployment confirmation.
- Register a content digest, plan version, dataset snapshot, and model card.
- Route single and bulk prediction through the deployment registry.
- For pooled models, reject target identities outside the frozen vocabulary.
- Expose model version, task, target scope, and limitations in Model Playground.

## 5. Frontend implementation work

1. Add study-list actions to target cards.
2. Add workspace route and target summary table.
3. Add AI recommendation editor with clear recommendation badges.
4. Add deterministic validation messages beside each editable control.
5. Add review-diff view before confirmation.
6. Add execution progress timeline and cancellation/retry states.
7. Add evaluation comparison table and model-card view.
8. Add approval and deployment confirmation dialogs.
9. Add Model Playground model/version/target selectors.
10. Preserve accessibility, keyboard navigation, reduced-motion behavior, and
    responsive layouts.

## 6. API surface

Required endpoints:

- `POST/GET/PATCH/DELETE /api/target-intelligence/workspaces`
- `POST/DELETE /api/target-intelligence/workspaces/:id/targets/:targetId`
- `POST/GET /api/target-intelligence/workspaces/:id/study-plans`
- `POST /api/target-intelligence/workspaces/:id/study-plans/:planId/validate`
- `POST /api/target-intelligence/workspaces/:id/training-runs`
- `GET /api/target-intelligence/workspaces/:id/training-runs/:runId`
- `POST /api/target-intelligence/workspaces/:id/training-runs/:runId/cancel`
- `POST /api/target-intelligence/workspaces/:id/training-runs/:runId/retry`
- `POST /api/target-intelligence/deployments`
- `PATCH /api/target-intelligence/deployments/:deploymentId`
- `POST /api/target-intelligence/deployments/:deploymentId/predict`
- `POST /api/target-intelligence/deployments/:deploymentId/bulk-predict`

All authenticated routes require ownership/RLS checks and return request IDs
for failures. Provider budget failures must be distinct from scientific
validation failures and must not be retried blindly.

## 7. Delivery phases and gates

### P0 — Freeze contract

Deliver schema, validation rules, example plans, model allowlist, and error
states. Gate: backend contract tests pass.

### P1 — Study List and workspace

Deliver target selection, snapshots, persistence, removal, and workspace UI.
Gate: authenticated add/remove/reload tests pass.

### P2 — AI plan review

Deliver structured dossier, provider response validation, editable controls,
recommendation display, and review diff. Gate: incompatible endpoint and
one-hot rules are tested; provider failures are controlled.

### P3 — Real data execution

Deliver ChEMBL collection, curation, preparation, durable runs, progress,
cancel/retry, and artifacts. Gate: live collection evidence plus deterministic
fixture training evidence.

### P4 — Evaluation and deployment

Deliver model cards, approval, registry, deactivation/rollback, and Model
Playground single/bulk prediction. Gate: separate and pooled fixture E2E pass.

### P5 — Scientific and operational hardening

Deliver frozen benchmark cases, independent review, production queue
supervision, provider budget alerts, distributed quotas, and manuscript/release
evidence. Gate: release matrix is green or every open limitation is explicit.

## 8. Acceptance tests

### Scientific

- Ki and IC50 cannot be pooled without an explicit valid compatibility rule.
- Units normalize deterministically and are displayed in the plan.
- One-hot target identity appears only for pooled multi-target studies.
- Pooled prediction rejects an unknown target identity.
- Classification thresholds report auditable positive/negative counts.
- Separate and pooled outputs retain target identity and provenance.
- Scaffold-disjoint metrics and applicability-domain coverage are reproducible.

### Product

- A target can be added/removed without collecting data.
- AI plan settings are editable, versioned, and visibly marked as advisory.
- Execution cannot start without confirmation.
- Deployment cannot start without artifact approval and a second confirmation.
- Cancellation and retry preserve prior run history.
- Model Playground exposes model type, target scope, version, and limitations.

### Security and operations

- Cross-user workspace/dataset/artifact/deployment access is denied.
- Provider keys, private literature, and raw model artifacts are not exposed.
- Duplicate workers cannot duplicate a run or deployment.
- Provider budget exhaustion returns an actionable controlled state.
- Quotas cover planning, chat, collection/training, and bulk prediction.
- Deletion and rollback are auditable and reversible where possible.

## 9. Current implementation mapping

The repository already contains substantial slices of P1–P4, including
versioned workspaces, structured study plans, ChEMBL dataset persistence,
curation, preparation, durable training, deployment, prediction, rollback, and
authenticated fixture E2E coverage. The remaining work is to close the release
gates: live provider-backed training/deployment evidence, cancellation/retry
browser coverage, benchmark cases, independent scientific review, production
queue supervision, and deployment-level operational monitoring.

The external OpenRouter workspace budget is currently exhausted. Do not spend
additional provider calls until the budget is restored; continue with local
fixtures, deterministic validation, security, and UI/E2E work.

## 10. Stop conditions

Stop and surface the issue instead of guessing when:

- target identity or endpoint compatibility cannot be verified;
- the provider returns malformed or budget-exceeded output;
- ChEMBL provenance is incomplete;
- a model artifact cannot be reproduced from its saved dataset and plan;
- deployment approval is missing;
- a user asks the LLM to override deterministic scientific or security rules.

