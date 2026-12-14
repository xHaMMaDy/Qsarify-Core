import { ARTIFACT_SELECT, publishedArtifact, publishedHistory } from "@/lib/workspace-publication"
import { apiError, apiOk, requestId } from "@/lib/target-intelligence/api-response"
import { getWorkspaceAccess, isWorkspaceV2Enabled, recordWorkspaceAudit } from "@/lib/target-intelligence/workspace-server"

export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f-]{36}$/i
const REVIEWABLE = ["trained", "ready_for_review"]
export async function GET(_request: Request, { params }: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await params
  const result = await getWorkspaceAccess(workspaceId)
  if (!result.access) return apiError(result.error || "Unable to load model candidates", result.status || 500, result.code || "artifact_access_failed", currentRequestId)
  if (!await isWorkspaceV2Enabled(result.access.supabase)) return apiError("Study Workspace V2 is not enabled", 404, "workspace_v2_disabled", currentRequestId)
  const artifacts = await publishedHistory(result.access.supabase, workspaceId, result.access.user.id).catch(() => null)
  if (!artifacts) return apiError("Unable to verify model candidates", 500, "artifacts_load_failed", currentRequestId)
  return apiOk({ artifacts, can_deploy: ["owner", "admin"].includes(result.access.role) }, 200, currentRequestId)
}

export async function PATCH(request: Request, { params }: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await params
  const result = await getWorkspaceAccess(workspaceId, ["owner", "admin", "reviewer"])
  if (!result.access) return apiError(result.error || "Unable to review model candidate", result.status || 500, result.code || "artifact_review_forbidden", currentRequestId)
  const body = await request.json().catch(() => null) as { artifact_id?: unknown; status?: unknown } | null
  if (!body || typeof body.artifact_id !== "string" || !UUID.test(body.artifact_id) || typeof body.status !== "string" || !["approved", "rejected"].includes(body.status)) return apiError("Only explicit approved/rejected review states are supported", 400, "invalid_artifact_review", currentRequestId)
  const status = body.status
  const artifact = await publishedArtifact(result.access.supabase, workspaceId, body.artifact_id)
  if (!artifact || !REVIEWABLE.includes(artifact.status))
    return apiError("Candidate not found or already reviewed", 404, "artifact_not_reviewable", currentRequestId)
  let update = result.access.supabase.from("ti_model_artifacts").update({
    status, approved_at: status === "approved" ? new Date().toISOString() : null,
    approved_by: status === "approved" ? result.access.user.id : null,
  }).eq("id", artifact.id).eq("workspace_id", workspaceId).eq("status", artifact.status)
    .eq("training_run_id", artifact.training_run_id).eq("user_id", artifact.user_id)
    .eq("architecture", artifact.architecture).eq("task_type", artifact.task_type).eq("model_family", artifact.model_family)
  update = artifact.workspace_target_id ? update.eq("workspace_target_id", artifact.workspace_target_id) : update.is("workspace_target_id", null)
  const { data, error } = await update.select(ARTIFACT_SELECT).single()
  if (error || !data) return apiError("Candidate not found or already reviewed", 404, "artifact_not_reviewable", currentRequestId)
  await recordWorkspaceAudit(result.access.supabase, workspaceId, result.access.user.id, `model_candidate_${status}`, { artifact_id: body.artifact_id })
  const { user_id: _owner, ...safe } = data
  return apiOk({ artifact: { ...safe, root_run_id: artifact.root_run_id, attempt_count: artifact.attempt_count } }, 200, currentRequestId)
}
