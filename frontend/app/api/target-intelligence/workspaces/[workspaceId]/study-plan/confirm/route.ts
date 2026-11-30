import { apiError, apiOk, requestId } from "@/lib/target-intelligence/api-response"
import { getWorkspaceAccess, isWorkspaceV2Enabled, recordWorkspaceAudit, UUID_PATTERN } from "@/lib/target-intelligence/workspace-server"

export const dynamic = "force-dynamic"

export async function POST(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await context.params
  if (!UUID_PATTERN.test(workspaceId)) return apiError("Invalid Study ID", 400, "invalid_workspace_id", currentRequestId)
  const access = await getWorkspaceAccess(workspaceId, ["owner", "admin", "editor"])
  if (!access.access) return apiError(access.error || "Unable to confirm Study plan", access.status || 500, access.code || "workspace_access_failed", currentRequestId)
  if (!await isWorkspaceV2Enabled(access.access.supabase)) return apiError("Study Workspace V2 is not enabled", 409, "workspace_v2_disabled", currentRequestId)
  const body = await request.json().catch(() => null) as { version_id?: unknown; plan?: unknown } | null
  const versionId = typeof body?.version_id === "string" && UUID_PATTERN.test(body.version_id) ? body.version_id : ""
  if (!versionId) return apiError("A valid plan version is required", 400, "plan_version_required", currentRequestId)
  const version = await access.access.supabase.from("ti_study_plan_versions").select("id,study_plan_id,plan,version_number").eq("id", versionId).maybeSingle()
  if (version.error || !version.data) return apiError("Study plan version not found", 404, "plan_version_not_found", currentRequestId)
  if (body?.plan && JSON.stringify(body.plan) !== JSON.stringify(version.data.plan)) return apiError("The plan changed after this version was loaded. Save the edits again.", 409, "stale_plan_version", currentRequestId)
  const now = new Date().toISOString()
  const updated = await access.access.supabase.from("ti_study_plans").update({ status: "awaiting_confirmation", confirmed_version_id: version.data.id, confirmed_at: now, confirmed_by: access.access.user.id, execution_snapshot: version.data.plan }).eq("id", version.data.study_plan_id).eq("workspace_id", workspaceId).select("id,current_version,status,confirmed_version_id,confirmed_at,confirmed_by,execution_snapshot").single()
  if (updated.error || !updated.data) return apiError("Unable to save confirmed plan", 500, "plan_confirmation_failed", currentRequestId)
  await access.access.supabase.from("ti_workspaces").update({ status: "ready_for_collection", last_step: "data", last_activity_at: now }).eq("id", workspaceId)
  await recordWorkspaceAudit(access.access.supabase, workspaceId, access.access.user.id, "study_plan_confirmed", { plan_version_id: version.data.id, version_number: version.data.version_number })
  return apiOk({ plan: updated.data, confirmed: true }, 200, currentRequestId)
}
