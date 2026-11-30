import type { StudyStep, WorkspaceRole } from "./workspace-contracts"

export type StudySummary = {
  id: string
  user_id: string
  name: string
  status: string
  original_question: string | null
  last_step: StudyStep
  role: WorkspaceRole
  target_count: number
  target_names: string[]
  dataset_status: string
  training_status: string
  deployment_status: string
  archived_at: string | null
  archive_expires_at: string | null
  created_at: string
  updated_at: string
  last_activity_at: string
  version: number
}

export type WorkspaceTarget = {
  id: string
  workspace_id: string
  report_id: string
  target_key: string
  target_snapshot: {
    canonical_name?: string
    identifiers?: { uniprot?: string | null; chembl_target?: string | null }
    gene_symbols?: string[]
    scores?: {
      biological_relevance?: number | null
      evidence_quality?: number | null
      qsar_readiness?: number | null
      explanations?: { chembl_activity_count?: number | null }
    }
  }
  added_by?: string | null
  created_at: string
}

export type StudyMember = {
  id: string
  user_id: string
  role: WorkspaceRole
  accepted_at: string | null
  created_at: string
  profile?: {
    email?: string | null
    full_name?: string | null
    first_name?: string | null
    last_name?: string | null
  } | null
}

export type StudyDetail = Omit<StudySummary, "role" | "target_count" | "target_names" | "dataset_status" | "training_status" | "deployment_status"> & {
  previous_status?: string | null
  deleted_at?: string | null
  confirmed_at?: string | null
}

export type StudyWorkspacePayload = {
  workspace: StudyDetail
  role: WorkspaceRole
  targets: WorkspaceTarget[]
  members: StudyMember[]
  audit_events?: Array<{ id: string; event_type: string; details: Record<string, unknown>; actor_user_id: string | null; created_at: string }>
  summary: {
    target_count: number
    target_names: string[]
    dataset_count: number
    training_run_count: number
    model_candidate_count: number
    deployment_count: number
    latest_dataset_status: string
    latest_training_status: string
    latest_deployment_status: string
  }
  request_id: string
}
