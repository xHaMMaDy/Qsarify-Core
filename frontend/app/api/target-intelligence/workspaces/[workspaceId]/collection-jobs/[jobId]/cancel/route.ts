import { NextRequest } from "next/server"
import { apiError, apiOk, requestId } from "@/lib/target-intelligence/api-response"
import { getWorkspaceAccess, isWorkspaceV2Enabled, UUID_PATTERN } from "@/lib/target-intelligence/workspace-server"

export async function POST(_request: NextRequest, context: { params: Promise<{ workspaceId: string; jobId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId, jobId } = await context.params
  if (!UUID_PATTERN.test(workspaceId) || !UUID_PATTERN.test(jobId)) return apiError("Invalid Study or collection job ID", 400, "invalid_id", currentRequestId)
  const access = await getWorkspaceAccess(workspaceId, ["owner", "admin", "editor"])
  if (!access.access) return apiError(access.error || "Unable to access Study", access.status || 500, access.code || "workspace_access_failed", currentRequestId)
  if (!await isWorkspaceV2Enabled(access.access.supabase)) return apiError("Study Workspace V2 is not enabled", 409, "workspace_v2_disabled", currentRequestId)
  const updated = await access.access.supabase.from("ti_collection_jobs").update({ cancel_requested: true, status: "cancelling", progress_stage: "cancelling" }).eq("id", jobId).eq("workspace_id", workspaceId).in("status", ["queued", "validating", "collecting", "retrying"]).select("id,status,progress_stage,cancel_requested,updated_at").single()
  if (updated.error || !updated.data) return apiError("Collection job is not cancellable", 409, "collection_job_not_cancellable", currentRequestId)
  return apiOk({ job: updated.data }, 200, currentRequestId)
}

