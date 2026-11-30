import "server-only"

import { createClient as createSupabaseClient, type SupabaseClient, type User } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/server"
import { isAdmin } from "@/lib/admin/admin-utils"
import type { WorkspaceRole } from "@/lib/target-intelligence/workspace-contracts"

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export type StudyRow = {
  id: string
  user_id: string
  name: string
  status: string
  previous_status: string | null
  original_question: string | null
  last_step: string
  archived_at: string | null
  archive_expires_at: string | null
  deleted_at: string | null
  created_at: string
  updated_at: string
  last_activity_at: string
  version: number
}

export type WorkspaceAccess = {
  supabase: SupabaseClient
  user: User
  workspace: StudyRow
  role: WorkspaceRole
}

export async function getAuthenticatedContext() {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  return { supabase, user, authError: error }
}

export async function isWorkspaceV2Enabled(supabase: SupabaseClient) {
  const { data, error } = await supabase.rpc("get_ti_capabilities")
  if (error) return false
  const settings = Array.isArray(data) ? data[0] : data
  return settings?.target_modeling_workspace_v2 === true
}

export function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) return null
  return createSupabaseClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export async function getWorkspaceAccess(
  workspaceId: string,
  allowedRoles?: readonly WorkspaceRole[],
): Promise<{ access?: WorkspaceAccess; status?: number; code?: string; error?: string }> {
  const { supabase, user } = await getAuthenticatedContext()
  if (!user) return { status: 401, code: "auth_required", error: "Authentication is required" }
  if (!UUID_PATTERN.test(workspaceId)) return { status: 400, code: "invalid_workspace_id", error: "Invalid Study ID" }

  const result = await supabase
    .from("ti_workspaces")
    .select("id,user_id,name,status,previous_status,original_question,last_step,archived_at,archive_expires_at,deleted_at,created_at,updated_at,last_activity_at,version")
    .eq("id", workspaceId)
    .is("deleted_at", null)
    .maybeSingle()

  if (result.error) return { status: 503, code: "workspace_schema_unavailable", error: "Study Workspace V2 is not available" }
  if (!result.data) return { status: 404, code: "workspace_not_found", error: "Study not found" }

  let role: WorkspaceRole | null = result.data.user_id === user.id ? "owner" : null
  if (!role) {
    const membership = await supabase
      .from("ti_workspace_members")
      .select("role")
      .eq("workspace_id", workspaceId)
      .eq("user_id", user.id)
      .not("accepted_at", "is", null)
      .is("revoked_at", null)
      .maybeSingle()
    if (membership.data?.role) role = membership.data.role as WorkspaceRole
  }
  if (!role && await isAdmin(user.id)) role = "admin"
  if (!role) return { status: 403, code: "workspace_forbidden", error: "You do not have access to this Study" }
  if (allowedRoles && !allowedRoles.includes(role)) {
    return { status: 403, code: "workspace_role_forbidden", error: "Your Study role does not allow this action" }
  }

  return { access: { supabase, user, workspace: result.data as StudyRow, role } }
}

export function targetDisplayName(snapshot: unknown) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return "Unresolved target"
  const name = (snapshot as Record<string, unknown>).canonical_name
  return typeof name === "string" && name.trim() ? name.trim() : "Unresolved target"
}

export async function recordWorkspaceAudit(
  supabase: SupabaseClient,
  workspaceId: string,
  actorUserId: string,
  eventType: string,
  details: Record<string, unknown> = {},
) {
  // Audit persistence is best-effort for compatibility while the additive P6
  // migration is being rolled out; workflow mutations remain authoritative.
  await supabase.from("ti_audit_events").insert({
    workspace_id: workspaceId,
    actor_user_id: actorUserId,
    event_type: eventType,
    details,
  })
}
