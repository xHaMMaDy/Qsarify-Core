import { NextRequest } from "next/server"
import { getFlaskHeaders, getFlaskUrl } from "@/lib/flask-proxy"
import { apiError, apiOk, requestId } from "@/lib/target-intelligence/api-response"
import { getWorkspaceAccess, isWorkspaceV2Enabled, UUID_PATTERN } from "@/lib/target-intelligence/workspace-server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const MAX_SELECTED_TARGETS = 20
const ACTIVITY_PATTERN = /^[A-Z0-9][A-Z0-9 _-]{0,29}$/

async function requireWorkspace(workspaceId: string, currentRequestId: string, roles: readonly string[]) {
  if (!UUID_PATTERN.test(workspaceId)) return { response: apiError("Invalid Study ID", 400, "invalid_workspace_id", currentRequestId) }
  const access = await getWorkspaceAccess(workspaceId, roles as never)
  if (!access.access) return { response: apiError(access.error || "Unable to access Study", access.status || 500, access.code || "workspace_access_failed", currentRequestId) }
  if (!await isWorkspaceV2Enabled(access.access.supabase)) return { response: apiError("Study Workspace V2 is not enabled", 409, "workspace_v2_disabled", currentRequestId) }
  return access.access
}

export async function GET(_request: NextRequest, context: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await context.params
  const access = await requireWorkspace(workspaceId, currentRequestId, ["owner", "admin", "editor", "reviewer", "viewer"])
  if ("response" in access) return access.response
  const jobs = await access.supabase.from("ti_collection_jobs").select("id,workspace_id,workspace_target_id,user_id,status,requested_config,progress_percent,progress_stage,record_count,error_code,error_message,idempotency_key,attempt_count,max_attempts,cancel_requested,queued_at,started_at,completed_at,created_at,updated_at").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(100)
  if (jobs.error) return apiError("Unable to load collection jobs", 500, "collection_jobs_load_failed", currentRequestId)
  return apiOk({ jobs: jobs.data || [] }, 200, currentRequestId)
}

export async function POST(request: NextRequest, context: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await context.params
  const access = await requireWorkspace(workspaceId, currentRequestId, ["owner", "admin", "editor"])
  if ("response" in access) return access.response
  if (!["ready_for_collection", "collecting", "data_review", "ready_for_training"].includes(access.workspace.status)) return apiError("Confirm the AI study plan before collecting data", 409, "plan_confirmation_required", currentRequestId)

  const body = await request.json().catch(() => null) as { workspace_target_ids?: unknown; activity_type?: unknown; threshold_nm?: unknown } | null
  if (!body || !Array.isArray(body.workspace_target_ids)) return apiError("workspace_target_ids must be an array", 400, "invalid_collection_request", currentRequestId)
  const targetIds = Array.from(new Set(body.workspace_target_ids.filter((value): value is string => typeof value === "string" && UUID_PATTERN.test(value))))
  if (!targetIds.length || targetIds.length > MAX_SELECTED_TARGETS) return apiError("Select between 1 and 20 Study targets", 400, "invalid_target_selection", currentRequestId)
  const activityType = typeof body.activity_type === "string" ? body.activity_type.trim().toUpperCase() : "IC50"
  const threshold = typeof body.threshold_nm === "number" ? body.threshold_nm : Number(body.threshold_nm ?? 10000)
  if (!ACTIVITY_PATTERN.test(activityType)) return apiError("Activity type is invalid", 400, "invalid_activity_type", currentRequestId)
  if (!Number.isFinite(threshold) || threshold <= 0 || threshold > 1_000_000_000) return apiError("Threshold must be a finite positive nM value", 400, "invalid_activity_threshold", currentRequestId)

  const targets = await access.supabase.from("ti_workspace_targets").select("id,workspace_id,user_id,target_snapshot,report_id").eq("workspace_id", workspaceId).in("id", targetIds)
  if (targets.error) return apiError("Unable to verify selected Study targets", 500, "target_lookup_failed", currentRequestId)
  if ((targets.data || []).length !== targetIds.length) return apiError("One or more selected targets are not available in this Study", 404, "target_not_found", currentRequestId)

  const config = { activity_type: activityType, threshold_nm: threshold, requested_at: new Date().toISOString() }
  const jobs: Array<Record<string, unknown>> = []
  for (const target of targets.data || []) {
    const idempotencyKey = (request.headers.get("Idempotency-Key") || "study-collection") + ":" + target.id
    const inserted = await access.supabase.from("ti_collection_jobs").insert({ workspace_id: workspaceId, workspace_target_id: target.id, user_id: access.workspace.user_id, status: "queued", requested_config: config, progress_percent: 0, progress_stage: "queued", record_count: 0, idempotency_key: idempotencyKey, attempt_count: 1, max_attempts: 3, cancel_requested: false }).select("id,workspace_id,workspace_target_id,status,requested_config,progress_percent,progress_stage,record_count,attempt_count,max_attempts,queued_at,created_at,updated_at").single()
    if (inserted.error || !inserted.data) {
      if (inserted.error?.code === "23505") {
        const existing = await access.supabase.from("ti_collection_jobs").select("id,workspace_id,workspace_target_id,status,requested_config,progress_percent,progress_stage,record_count,attempt_count,max_attempts,queued_at,created_at,updated_at").eq("workspace_target_id", target.id).eq("idempotency_key", idempotencyKey).maybeSingle()
        if (existing.data) { jobs.push({ ...existing.data, reused: true }); continue }
      }
      return apiError("Unable to create a durable collection job", 500, "collection_job_create_failed", currentRequestId)
    }
    jobs.push(inserted.data)
  }

  const started: Record<string, string> = {}
  for (const job of jobs) {
    if (typeof job.id !== "string") continue
    try {
      const response = await fetch(getFlaskUrl("/api/target-intelligence/collection-job-execute"), { method: "POST", headers: await getFlaskHeaders(request, "application/json"), body: JSON.stringify({ job_id: job.id }), cache: "no-store" })
      started[job.id] = response.ok ? "started" : "queued_worker_fallback"
    } catch { started[job.id] = "queued_worker_fallback" }
  }
  await access.supabase.from("ti_workspaces").update({ status: "collecting", last_step: "data", last_activity_at: new Date().toISOString() }).eq("id", workspaceId)
  return apiOk({ jobs, started }, 202, currentRequestId)
}

