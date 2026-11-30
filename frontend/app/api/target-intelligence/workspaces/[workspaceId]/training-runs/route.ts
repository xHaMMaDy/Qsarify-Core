import { NextResponse } from "next/server"
import { apiError, apiOk, requestId } from "@/lib/target-intelligence/api-response"
import { getWorkspaceAccess, isWorkspaceV2Enabled, recordWorkspaceAudit } from "@/lib/target-intelligence/workspace-server"
import type { WorkspaceRole } from "@/lib/target-intelligence/workspace-contracts"

export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f-]{36}$/i
const MODELS = new Set(["linear_regression", "logistic_regression", "random_forest", "extra_trees", "hist_gradient_boosting", "xgboost", "support_vector_machine", "neural_network"])
const DAILY_TRAINING_LIMIT = Math.max(1, Number(process.env.QSARIFY_WORKSPACE_TRAINING_DAILY_LIMIT || 3))
const CONCURRENT_TRAINING_LIMIT = Math.max(1, Number(process.env.QSARIFY_WORKSPACE_TRAINING_CONCURRENT_LIMIT || 1))
const RUN_SELECT = "id,workspace_id,parent_run_id,execution_scope,dataset_ids,task_type,architecture,model_names,status,progress_stage,progress_percent,attempt_count,max_attempts,cancel_requested,result_summary,artifact_ids,warnings,expected_cost,expected_runtime_seconds,last_error,queued_at,started_at,completed_at,expires_at,created_at,updated_at"

type DatasetRow = { id: string; workspace_target_id: string; status: string; record_count: number | null }
type RunBody = { confirm_training?: boolean; dataset_ids?: unknown; task_type?: string; architecture?: string; model_names?: unknown; configuration_snapshot?: unknown }

function roleError(result: { error?: string; status?: number; code?: string }, currentRequestId: string) {
  return apiError(result.error || "Unable to access Study training", result.status || 500, result.code || "training_access_failed", currentRequestId)
}

export async function GET(_request: Request, { params }: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await params
  const access = await getWorkspaceAccess(workspaceId)
  if (!access.access) return roleError(access, currentRequestId)
  if (!await isWorkspaceV2Enabled(access.access.supabase)) return apiError("Study Workspace V2 is not enabled", 404, "workspace_v2_disabled", currentRequestId)
  const { data, error } = await access.access.supabase.from("ti_training_runs").select(RUN_SELECT).eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(50)
  if (error) return apiError("Unable to load training runs", 500, "training_runs_load_failed", currentRequestId)
  return apiOk({ runs: data || [] }, 200, currentRequestId)
}

export async function POST(request: Request, { params }: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await params
  const access = await getWorkspaceAccess(workspaceId, ["owner", "admin", "editor"] as readonly WorkspaceRole[])
  if (!access.access) return roleError(access, currentRequestId)
  if (!await isWorkspaceV2Enabled(access.access.supabase)) return apiError("Study Workspace V2 is not enabled", 404, "workspace_v2_disabled", currentRequestId)
  const body = await request.json().catch(() => null) as RunBody | null
  const datasetIds = Array.isArray(body?.dataset_ids) ? body!.dataset_ids.filter((value): value is string => typeof value === "string") : []
  const uniqueDatasetIds = Array.from(new Set(datasetIds))
  const taskType = body?.task_type === "regression" || body?.task_type === "classification" ? body.task_type : ""
  const architecture = body?.architecture === "separate_models" || body?.architecture === "pooled_multitarget" || body?.architecture === "both" ? body.architecture : ""
  const modelNames = Array.isArray(body?.model_names) ? body!.model_names.filter((value): value is string => typeof value === "string" && MODELS.has(value)) : []
  if (body?.confirm_training !== true) return apiError("Explicit training confirmation is required", 409, "training_confirmation_required", currentRequestId)
  if (!uniqueDatasetIds.length || uniqueDatasetIds.length > 20 || uniqueDatasetIds.some((value) => !UUID.test(value)) || !taskType || !architecture || !modelNames.length) return apiError("Valid datasets, task, architecture, and model families are required", 400, "invalid_training_configuration", currentRequestId)

  const idempotencyKey = request.headers.get("Idempotency-Key")?.trim().slice(0, 160) || null
  if (idempotencyKey) {
    const existing = await access.access.supabase.from("ti_training_runs").select(RUN_SELECT).eq("workspace_id", workspaceId).contains("configuration_snapshot", { idempotency_key: idempotencyKey }).order("created_at", { ascending: false }).limit(1).maybeSingle()
    if (!existing.error && existing.data) return apiOk({ run: existing.data, idempotent_replay: true }, 202, currentRequestId)
  }

  const dayStart = new Date(); dayStart.setUTCHours(0, 0, 0, 0)
  const daily = await access.access.supabase.from("ti_training_runs").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).in("execution_scope", ["single", "parent"]).gte("created_at", dayStart.toISOString())
  if ((daily.count || 0) >= DAILY_TRAINING_LIMIT) return apiError(`Daily Study training quota reached (${DAILY_TRAINING_LIMIT})`, 429, "training_quota_exceeded", currentRequestId, { limit: DAILY_TRAINING_LIMIT })
  const active = await access.access.supabase.from("ti_training_runs").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).in("execution_scope", ["single", "parent"]).in("status", ["queued", "validating", "training", "evaluating", "cancelling", "retrying"])
  if ((active.count || 0) >= CONCURRENT_TRAINING_LIMIT) return apiError("Another Study training run is already active", 409, "training_concurrency_limit", currentRequestId, { limit: CONCURRENT_TRAINING_LIMIT })

  const datasets = await access.access.supabase.from("ti_training_datasets").select("id,workspace_target_id,status,record_count").in("id", uniqueDatasetIds).eq("workspace_id", workspaceId)
  if (datasets.error) return apiError("Unable to verify training datasets", 500, "training_dataset_check_failed", currentRequestId)
  const datasetRows = (datasets.data || []) as DatasetRow[]
  if (datasetRows.length !== uniqueDatasetIds.length || datasetRows.some((dataset) => dataset.status !== "ready_for_training")) return apiError("Every selected dataset must be ready_for_training", 409, "datasets_not_ready", currentRequestId)
  const targetCount = new Set(datasetRows.map((dataset) => dataset.workspace_target_id)).size
  if ((architecture === "pooled_multitarget" || architecture === "both") && targetCount < 2) return apiError("Pooled training requires at least two selected target datasets", 409, "pooled_training_requires_multiple_targets", currentRequestId)
  const expectedRuntimeSeconds = Math.max(30, Math.min(7200, datasetRows.reduce((sum, dataset) => sum + Number(dataset.record_count || 0), 0) * Math.max(modelNames.length, 1) / 20))
  const configurationSnapshot = { ...(body?.configuration_snapshot && typeof body.configuration_snapshot === "object" && !Array.isArray(body.configuration_snapshot) ? body.configuration_snapshot : {}), idempotency_key: idempotencyKey, confirmed_at: new Date().toISOString(), selected_target_count: targetCount }
  const base = { workspace_id: workspaceId, user_id: access.access.user.id, dataset_ids: uniqueDatasetIds, task_type: taskType, architecture, model_names: Array.from(new Set(modelNames)), status: "queued", progress_stage: "queued", progress_percent: 0, attempt_count: 1, expected_cost: 0, expected_runtime_seconds: Math.ceil(expectedRuntimeSeconds), expires_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(), configuration_snapshot: configurationSnapshot }
  const parentInsert = await access.access.supabase.from("ti_training_runs").insert({ ...base, execution_scope: architecture === "both" ? "parent" : "single" }).select(RUN_SELECT).single()
  if (parentInsert.error || !parentInsert.data) return apiError("Unable to create training run", 500, "training_run_create_failed", currentRequestId)

  let childRuns: unknown[] = []
  if (architecture === "both") {
    const children = await access.access.supabase.from("ti_training_runs").insert([
      { ...base, parent_run_id: parentInsert.data.id, architecture: "separate_models", execution_scope: "separate_child" },
      { ...base, parent_run_id: parentInsert.data.id, architecture: "pooled_multitarget", execution_scope: "pooled_child" },
    ]).select(RUN_SELECT)
    if (children.error) {
      await access.access.supabase.from("ti_training_runs").delete().eq("id", parentInsert.data.id)
      return apiError("Unable to create both-architecture child runs", 500, "training_child_create_failed", currentRequestId)
    }
    childRuns = children.data || []
  }
  await recordWorkspaceAudit(access.access.supabase, workspaceId, access.access.user.id, "training_run_created", { run_id: parentInsert.data.id, architecture, task_type: taskType, dataset_count: uniqueDatasetIds.length, child_count: childRuns.length })
  return apiOk({ run: parentInsert.data, child_runs: childRuns, requires_training_confirmation: false }, 202, currentRequestId)
}
