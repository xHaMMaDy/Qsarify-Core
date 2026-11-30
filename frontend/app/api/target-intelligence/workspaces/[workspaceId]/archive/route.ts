import { apiError, apiOk, requestId } from "@/lib/target-intelligence/api-response"
import { getWorkspaceAccess, recordWorkspaceAudit } from "@/lib/target-intelligence/workspace-server"

export async function POST(_request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await context.params
  const result = await getWorkspaceAccess(workspaceId, ["owner", "admin"])
  if (!result.access) return apiError(result.error || "Unable to archive Study", result.status || 500, result.code || "workspace_archive_failed", currentRequestId)
  if (result.access.workspace.status === "archived") return apiOk({ workspace: result.access.workspace }, 200, currentRequestId)

  const archivedAt = new Date()
  const archiveExpiresAt = new Date(archivedAt.getTime() + 30 * 24 * 60 * 60 * 1000)
  const updated = await result.access.supabase
    .from("ti_workspaces")
    .update({
      previous_status: result.access.workspace.status,
      status: "archived",
      archived_at: archivedAt.toISOString(),
      archive_expires_at: archiveExpiresAt.toISOString(),
      last_activity_at: archivedAt.toISOString(),
      version: result.access.workspace.version + 1,
    })
    .eq("id", workspaceId)
    .select("id,user_id,name,status,previous_status,original_question,last_step,archived_at,archive_expires_at,created_at,updated_at,last_activity_at,version")
    .single()
  if (updated.error || !updated.data) return apiError("Unable to archive Study", 500, "workspace_archive_failed", currentRequestId)
  await recordWorkspaceAudit(result.access.supabase, workspaceId, result.access.user.id, "study_archived", { previous_status: result.access.workspace.status, archive_expires_at: archiveExpiresAt.toISOString() })
  return apiOk({ workspace: updated.data }, 200, currentRequestId)
}
