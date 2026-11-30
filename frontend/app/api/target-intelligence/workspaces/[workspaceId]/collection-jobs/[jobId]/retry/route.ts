import { NextRequest } from "next/server"
import { getFlaskHeaders, getFlaskUrl } from "@/lib/flask-proxy"
import { apiError, apiOk, requestId } from "@/lib/target-intelligence/api-response"
import { getWorkspaceAccess, isWorkspaceV2Enabled, UUID_PATTERN } from "@/lib/target-intelligence/workspace-server"

export async function POST(request: NextRequest, context: { params: Promise<{ workspaceId: string; jobId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId, jobId } = await context.params
  if (!UUID_PATTERN.test(workspaceId) || !UUID_PATTERN.test(jobId)) return apiError("Invalid Study or collection job ID", 400, "invalid_id", currentRequestId)
  const access = await getWorkspaceAccess(workspaceId, ["owner", "admin", "editor"])
  if (!access.access) return apiError(access.error || "Unable to access Study", access.status || 500, access.code || "workspace_access_failed", currentRequestId)
  if (!await isWorkspaceV2Enabled(access.access.supabase)) return apiError("Study Workspace V2 is not enabled", 409, "workspace_v2_disabled", currentRequestId)
  const current = await access.access.supabase.from("ti_collection_jobs").select("id,status,attempt_count,max_attempts").eq("id", jobId).eq("workspace_id", workspaceId).maybeSingle()
  if (current.error || !current.data) return apiError("Collection job not found", 404, "collection_job_not_found", currentRequestId)
  if (!["failed", "cancelled"].includes(current.data.status)) return apiError("Only failed or cancelled jobs can be retried", 409, "collection_job_not_retryable", currentRequestId)
  if (Number(current.data.attempt_count || 0) >= Number(current.data.max_attempts || 3)) return apiError("Collection job retry limit reached", 409, "collection_job_retry_limit", currentRequestId)
  const updated = await access.access.supabase.from("ti_collection_jobs").update({ status: "retrying", progress_stage: "retrying", progress_percent: 0, error_code: null, error_message: null, cancel_requested: false, attempt_count: Number(current.data.attempt_count || 0) + 1, started_at: null, completed_at: null }).eq("id", jobId).eq("workspace_id", workspaceId).select("id,status,progress_stage,progress_percent,attempt_count,max_attempts").single()
  if (updated.error || !updated.data) return apiError("Unable to retry collection job", 500, "collection_job_retry_failed", currentRequestId)
  try { await fetch(getFlaskUrl("/api/target-intelligence/collection-job-execute"), { method: "POST", headers: await getFlaskHeaders(request, "application/json"), body: JSON.stringify({ job_id: jobId }), cache: "no-store" }) } catch { /* worker fallback will claim retrying */ }
  return apiOk({ job: updated.data }, 202, currentRequestId)
}
