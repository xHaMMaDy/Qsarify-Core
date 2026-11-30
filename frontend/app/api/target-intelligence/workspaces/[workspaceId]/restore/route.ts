import { apiError, apiOk, requestId } from "@/lib/target-intelligence/api-response"
import { STUDY_STATUSES } from "@/lib/target-intelligence/workspace-contracts"
import { getWorkspaceAccess, recordWorkspaceAudit } from "@/lib/target-intelligence/workspace-server"

const RESTORABLE = new Set<string>(STUDY_STATUSES.filter((status) => !["archived", "deleting", "deleted", "cancelling"].includes(status)))

export async function POST(_request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await context.params
  const result = await getWorkspaceAccess(workspaceId, ["owner", "admin"])
  if (!result.access) return apiError(result.error || "Unable to restore Study", result.status || 500, result.code || "workspace_restore_failed", currentRequestId)
  if (result.access.workspace.status !== "archived") return apiError("Only an archived Study can be restored", 409, "workspace_not_archived", currentRequestId)

  const restoredStatus = result.access.workspace.previous_status && RESTORABLE.has(result.access.workspace.previous_status)
    ? result.access.workspace.previous_status
    : "draft"
  const now = new Date().toISOString()
  const updated = await result.access.supabase
    .from("ti_workspaces")
    .update({
      status: restoredStatus,
      previous_status: null,
      archived_at: null,
      archive_expires_at: null,
      last_activity_at: now,
      version: result.access.workspace.version + 1,
    })
    .eq("id", workspaceId)
    .select("id,user_id,name,status,previous_status,original_question,last_step,archived_at,archive_expires_at,created_at,updated_at,last_activity_at,version")
    .single()
  if (updated.error || !updated.data) return apiError("Unable to restore Study", 500, "workspace_restore_failed", currentRequestId)
  await recordWorkspaceAudit(result.access.supabase, workspaceId, result.access.user.id, "study_restored", { restored_status: restoredStatus })
  return apiOk({ workspace: updated.data }, 200, currentRequestId)
}
