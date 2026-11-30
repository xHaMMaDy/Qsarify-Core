export const WORKSPACE_CONTRACT_VERSION = "workspace-v2-p0" as const
export const TARGET_MODELING_WORKSPACE_V2_FLAG = "target_modeling_workspace_v2" as const
export const MAX_TARGETS_PER_STUDY = 20
export const LOW_ACTIVITY_WARNING_THRESHOLD = 50

export const STUDY_STEPS = [
  "overview",
  "plan",
  "data",
  "datasets",
  "training",
  "review",
  "deploy",
  "playground",
] as const

export const STUDY_STATUSES = [
  "draft",
  "planning",
  "ready_for_collection",
  "collecting",
  "data_review",
  "ready_for_training",
  "training",
  "candidate_review",
  "ready_for_deployment",
  "deploying",
  "ready",
  "archived",
  "deleting",
  "deleted",
  "failed",
  "cancelling",
  "cancelled",
] as const

export const WORKSPACE_ROLES = ["owner", "editor", "reviewer", "viewer", "admin"] as const
export const COLLECTION_JOB_STATUSES = ["queued", "validating", "collecting", "completed", "failed", "cancelling", "cancelled", "retrying"] as const
export const DATASET_STATUSES = ["planned", "collecting", "collected", "curating", "curated", "preparing", "ready_for_training", "failed", "superseded"] as const
export const TRAINING_RUN_STATUSES = ["queued", "validating", "featurizing", "training", "evaluating", "ready_for_review", "failed", "retrying", "cancelling", "cancelled"] as const
export const MODEL_STATUSES = ["training", "ready_for_review", "approved", "rejected", "deploying", "deployed", "disabled", "failed"] as const
export const DEPLOYMENT_STATUSES = ["draft", "validating", "active", "disabled", "failed", "superseded"] as const

export type StudyStep = (typeof STUDY_STEPS)[number]
export type StudyStatus = (typeof STUDY_STATUSES)[number]
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number]
export type CollectionJobStatus = (typeof COLLECTION_JOB_STATUSES)[number]
export type DatasetStatus = (typeof DATASET_STATUSES)[number]
export type TrainingRunStatus = (typeof TRAINING_RUN_STATUSES)[number]
export type ModelStatus = (typeof MODEL_STATUSES)[number]
export type DeploymentStatus = (typeof DEPLOYMENT_STATUSES)[number]

export type WorkspaceV2Capabilities = {
  target_modeling_workspace_v2: boolean
}

export function isStudyStep(value: string): value is StudyStep {
  return STUDY_STEPS.includes(value as StudyStep)
}

