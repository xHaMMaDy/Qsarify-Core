# Target Modeling Workspace and AI Training Orchestration Plan

Status: Approved implementation plan — execution in progress  
Date: 2026-09-12  
Scope: Target selection → AI QSAR planning → data collection → training → evaluation → Model Playground deployment

Detailed implementation sequence and acceptance gates: see
`TARGET_MODELING_EXECUTION_PLAN.md`.

## 1. Product objective

Add a Target Modeling Workspace to Target Intelligence. Researchers can select one or more ranked human protein targets, review their evidence and ChEMBL readiness, ask AI to propose a scientifically appropriate QSAR study plan, and optionally execute the approved plan through a traceable workflow.

The feature must support two modeling architectures:

1. Separate target-specific models.
2. One pooled multi-target model with target identity represented as a categorical input feature, encoded for modeling when appropriate.

The system must never silently collect data, train models, or deploy models. Each execution requires explicit user confirmation, and deployment requires a second confirmation after evaluation.

## 2. Confirmed decisions

- Each target can be added to a **QSAR Study List** inside a versioned **Target Modeling Workspace**.
- The workspace can contain one or multiple targets, datasets, AI study plans, training runs, and model versions.
- Regression and classification are both supported, but they are separate tasks with separate datasets, models, metrics, and model cards.
- Users can choose:
  - Separate target-specific models.
  - One pooled multi-target model.
  - AI recommendation followed by user confirmation.
- Users can choose AI-recommended model families or manually select the model family.
- Initial model comparison uses individual classical QSAR models. Ensembles are deferred to an advanced phase.
- Low-quality targets remain visible with warnings; users decide whether to exclude them.
- A pooled model rejects prediction for a target identity that was not present during training.
- “All targets” prediction means batch prediction across the trained target set, with target identity included in every output row.
- Each target-specific model receives its own dataset, metrics, applicability domain, provenance, and model card.
- Multiple study plans can be saved, compared, edited, and versioned before execution.
- The user confirms before collection/training and confirms again before deployment.

## 2A. Final product decisions from review

These decisions resolve the remaining design questions and are binding for the
implementation unless a later workspace version explicitly supersedes them:

- **Both architectures are supported:** the user may run separate target-specific
  models, a pooled multi-target model, or ask the AI to recommend one. The UI must
  keep the user choice visible and editable.
- **Target identity encoding is conditional:** one-hot encoding is offered only
  when more than one target is included in a pooled study. It is not applied to
  a single-target model and it does not encode the biological response.
- **The UI must explain the reason for one-hot encoding:** target identity is a
  categorical covariate; encoding it prevents a model from treating arbitrary
  target IDs as ordered numeric values while allowing one model to learn
  target-specific offsets/patterns. It is not a substitute for compatible
  endpoint definitions or adequate per-target data.
- **AI recommendation is advisory:** the recommended architecture, task,
  endpoint grouping, threshold, split, model family, and preprocessing settings
  are shown as a highlighted recommendation. The user can accept, edit, or
  override each execution-relevant setting.
- **Scientific correctness has priority over convenience:** incompatible
  endpoints, units, labels, or target identities must remain separated or be
  explicitly rejected. No AI recommendation can bypass deterministic checks.
- **The user decides the execution scope:** target-specific, pooled, or both
  workflows can be prepared, but collection/training/deployment never starts
  without an explicit confirmation for the selected scope.
- **Prediction supports both modes:** deployed target-specific models support
  their target only; deployed pooled models support single-target and bulk
  prediction only for target identities present in the frozen training
  vocabulary. Unknown targets fail with an actionable message.
- **Advanced choices remain opt-in:** class balancing, threshold changes,
  optional target exclusion, and manual model-family selection are presented as
  explicit controls with defaults grounded in the AI recommendation and
  deterministic validation.

## 3. Scientific compatibility rules

### 3.1 Endpoint policy

QSARify must not automatically pool incompatible endpoints.

- IC50, Ki, Kd, EC50, potency, and other endpoint types remain separate by default.
- Units must be normalized before pooling.
- Ki and IC50 are not interchangeable.
- Conversion to pActivity/pIC50 is allowed only for scientifically compatible endpoint/unit groups and requires user confirmation.
- The AI may propose compatible groups, but deterministic validation must approve the grouping before execution.
- If compatibility is uncertain, the workflow defaults to separate models and shows the reason.

### 3.2 Target identity in pooled models

One-hot encoding represents target identity as an input feature. It is not one-hot encoding of the biological response.

For pooled models:

- Every training row must contain a normalized target identity.
- The target identity vocabulary is frozen in the model artifact.
- Prediction requires one of the trained target identities.
- Unknown targets are rejected, not silently mapped to an existing target.
- The report must show the number of records per target and warn when one target dominates the pooled dataset.

### 3.3 Classification thresholds

Target-specific active/inactive thresholds are scientifically acceptable when activity distributions differ, but they must be explicit.

- The AI may recommend per-target thresholds.
- The recommendation must show the rule, endpoint, unit, and resulting class balance.
- The user can edit or exclude a target.
- Threshold changes create a new dataset and study-plan version.
- Classification metrics must include MCC and balanced accuracy in addition to Accuracy, Precision, Recall, F1, ROC-AUC, and PR-AUC.

### 3.4 Regression

Regression workflows preserve continuous activity values and use compatible transformed values only when approved. Thresholds may be used for optional filtering, but must not silently convert regression into classification.

## 4. User workflow

### Step 1 — Select targets

Each ranked target card receives an action:

**Add to QSAR Study List**

The action records the target snapshot, report ID, source IDs, scores, ChEMBL mapping, and retrieval timestamp. Adding a target does not collect data or start training.

The card changes to **Added to study list** and allows removal.

### Step 2 — Open QSAR Study List

The workspace displays:

- Selected targets.
- Rank and evidence scores.
- UniProt and ChEMBL IDs.
- ChEMBL activity-record counts.
- Endpoint and unit availability.
- Missing-data warnings.
- Biological relevance and QSAR-readiness labels.
- Separate-model versus pooled-model readiness.

### Step 3 — Generate AI QSAR Study Plan

The AI receives a structured target dossier, not an unbounded page dump:

- Target identity and normalized IDs.
- Gene symbols and aliases.
- Literature evidence and citations.
- Biological relevance/evidence-quality/QSAR-readiness scores.
- ChEMBL target mapping.
- ChEMBL activity counts by endpoint, unit, and target.
- Duplicate and missing-data summaries when available.
- Existing project/model constraints.

The AI returns a versioned structured recommendation containing:

- Modeling task: regression, classification, or both.
- Endpoint groups considered compatible.
- Suggested activity transformation.
- Suggested classification thresholds.
- Separate versus pooled architecture recommendation.
- One-hot target-identity recommendation where applicable.
- Candidate model families.
- Feature representation.
- Split strategy.
- Class-balance strategy.
- Applicability-domain plan.
- Evaluation metrics.
- Expected dataset size and risks.
- Confidence, rationale, and missing information.

The UI labels this clearly as:

**AI recommendation — review before execution**

### Step 4 — User edits and confirms

The user can edit every execution-relevant setting. The confirmation screen shows a before/after diff when the user changes an AI recommendation.

The first confirmation authorizes:

- Data retrieval.
- Curation.
- Dataset creation.
- Model training.

### Step 5 — Execute workflow

The job runs asynchronously with visible stages:

1. Validating target and endpoint compatibility.
2. Collecting ChEMBL records.
3. Standardizing and curating compounds.
4. Deduplicating and resolving activity records.
5. Creating regression/classification datasets.
6. Computing descriptors/fingerprints.
7. Running scaffold-disjoint evaluation.
8. Training selected candidate models.
9. Computing MCC, balanced accuracy, ROC-AUC, PR-AUC, and applicability-domain results.
10. Creating model cards and artifacts.

### Step 6 — Evaluate and deploy

The evaluation screen shows:

- Per-target metrics.
- Pooled-model metrics, if used.
- Data counts and class balance.
- Scaffold split summary.
- Applicability-domain coverage.
- Warnings and limitations.
- AI recommendation versus actual selected model.

The second confirmation authorizes deployment to Model Playground.

Deployment creates:

- A versioned model registry entry.
- A target/task selector for Model Playground.
- Single-prediction support.
- Bulk-prediction support.
- Model card and provenance links.
- Rollback/deactivation metadata.

## 5. AI recommendation contract

The AI must return validated structured JSON. It may recommend settings but cannot bypass deterministic validation.

Required fields:

```json
{
  "task_types": ["regression", "classification"],
  "architecture": "separate_models | pooled_multitarget | user_choice_required",
  "endpoint_groups": [],
  "target_encoding": "none | one_hot_target_identity",
  "activity_transform": {},
  "classification_thresholds": [],
  "candidate_models": [],
  "feature_strategy": {},
  "split_strategy": "scaffold_disjoint",
  "class_balance_strategy": {},
  "applicability_domain": {},
  "evaluation_metrics": [],
  "estimated_records": {},
  "warnings": [],
  "rationale": [],
  "confidence": 0.0
}
```

Deterministic validation rejects:

- Unknown targets.
- Unsupported endpoint combinations.
- Invalid units or transformations.
- Untrained target identities in pooled prediction.
- Invalid model names or hyperparameters.
- Missing split strategy.
- Missing provenance.

## 6. Initial model strategy

Version 1 compares individual models, not ensembles:

- Logistic Regression / Linear Regression baselines.
- Random Forest.
- ExtraTrees.
- Gradient Boosting / HistGradientBoosting.
- XGBoost where already supported and available.

The AI recommends a shortlist, but the user may select a model family manually or request comparison of the supported candidates. Ensemble modeling is deferred until a benchmark demonstrates a reproducible benefit.

## 7. Data model additions

Add versioned entities linked to existing Target Intelligence and QSARify records:

- `ti_workspaces`
- `ti_workspace_targets`
- `ti_study_plans`
- `ti_study_plan_versions`
- `ti_training_runs`
- `ti_training_datasets`
- `ti_model_candidates`
- `ti_model_cards`
- `ti_model_deployments`

Every entity must include owner, created/updated timestamps, status, provenance/version identifiers, and deletion behavior.

Recommended statuses:

`draft → planned → awaiting_confirmation → collecting → curating → training → evaluating → awaiting_deployment_confirmation → deploying → ready`

Failure/cancellation states:

`failed`, `cancelled`, `expired`, `rejected`, `not_ready`

## 8. API and worker plan

### Workspace APIs

- Create/list/update/delete workspace.
- Add/remove/list workspace targets.
- Create and version study plans.
- Compare study-plan versions.
- Confirm execution.
- Read job progress and logs.
- Read dataset/model artifacts.
- Confirm deployment.
- List/deactivate/rollback deployed models.

### Worker requirements

- Atomic job claiming.
- Retry-safe stages.
- Cancellation checks between stages.
- Idempotent dataset and model artifact creation.
- Explicit provider/source failures.
- No fabricated metrics or scientific fallback results.
- Usage/quota accounting for AI recommendations and training jobs.

## 9. Quality and deployment policy

Quality gates are soft warnings initially, not automatic blockers. However, deployment always requires explicit user confirmation and clearly displays warnings.

Recommended warnings:

- Very small dataset.
- Severe class imbalance.
- Weak scaffold-disjoint performance.
- Low MCC or balanced accuracy.
- Poor applicability-domain coverage.
- Target imbalance in pooled modeling.
- Unsupported or sparse endpoint mapping.
- Unresolved ChEMBL target identity.

## 10. Security and reproducibility

- User ownership and RLS apply to workspaces, datasets, model artifacts, and deployments.
- Provider keys remain deployment secrets.
- Uploaded literature remains untrusted evidence and never becomes instructions.
- AI recommendations, user edits, confirmations, and execution events are audited.
- Data collection/training/deployment are never triggered by an LLM message alone.
- Delete workspace must cascade to uploads, extracted evidence, datasets, model artifacts, and deployment metadata according to retention policy.
- Every deployed model must be reproducible from the saved study-plan version and dataset snapshot.

## 11. Testing and acceptance criteria

### Scientific tests

- Endpoint compatibility rejects Ki/IC50 mixing.
- Unit normalization is deterministic.
- Target-specific thresholds produce auditable class counts.
- Pooled target encoding includes only trained target identities.
- Unknown targets are rejected at prediction time.
- Separate and pooled models preserve correct target labels.

### Product tests

- Target can be added/removed from the study list.
- AI study plan is editable and versioned.
- User confirmation is required before execution.
- Second confirmation is required before deployment.
- Separate and pooled workflows produce correct artifacts.
- Model Playground exposes both deployed model types.

### Reliability/security tests

- Jobs can be cancelled and retried safely.
- Duplicate workers cannot duplicate training or deployment.
- Provider failure produces a controlled state.
- Unauthorized users cannot access workspace/model records.
- Deletion removes derived records and private files.
- Quotas cover AI planning, training, and chat separately.

## 12. Implementation phases and delivery gates

### Phase A — Contracts and schema — complete

Create migrations, JSON schemas, statuses, API contracts, and deterministic compatibility validators.

### Phase B — QSAR Study List — complete

Add target selection, workspace persistence, saved targets, removal, and provenance snapshots.

### Phase C — AI Study Plan — complete for planning/review slice

Add target dossier assembly, structured provider response, rationale display, editable settings, versioning, and review UI.

### Phase D — Dataset and training orchestration — beta slice implemented; production supervision open

Connect ChEMBL collection, curation, feature engineering, separate/pooled training,
evaluation, cancellation, and progress tracking. The current beta slice has real
collection handoff, dataset snapshots, curation, preparation, durable queued
training runs, atomic claims, progress, cancellation requests, bounded retries,
candidate comparison, metrics, AD summaries, local artifacts, and
approval/rejection metadata. Production queue supervision and benchmark coverage
remain release gates.

### Phase E — Model cards and deployment — beta slice implemented; operations open

Create model registry integration, Model Playground deployment, single/bulk prediction routing, model cards, and second confirmation. The beta slice now validates approved artifacts server-side, persists deployment digests, rejects unknown pooled targets, and exposes single/bulk workspace prediction. Deactivation/rollback and authenticated full-workflow evidence remain open.

### Phase F — Validation and publication evidence

Run scientific fixtures, benchmark cases, reproducibility checks, security tests, and update the manuscript only after evidence is complete.

## 13. Manuscript impact

Do not claim this workflow as an established platform capability until:

- Separate and pooled workflows are implemented.
- AI recommendations are validated against deterministic compatibility rules.
- Training/deployment provenance is complete.
- Model Playground integration is tested.
- Scientific benchmark and independent review gates pass.

Before those gates, describe it as planned Target Modeling Workspace functionality.
