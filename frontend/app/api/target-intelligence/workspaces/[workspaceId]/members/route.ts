import { apiError, apiOk, requestId } from "@/lib/target-intelligence/api-response"
import { WORKSPACE_ROLES, type WorkspaceRole } from "@/lib/target-intelligence/workspace-contracts"
import { getServiceClient, getWorkspaceAccess, UUID_PATTERN } from "@/lib/target-intelligence/workspace-server"

const ASSIGNABLE_ROLES = new Set<WorkspaceRole>(WORKSPACE_ROLES.filter((role) => role !== "owner"))

async function memberProfiles(userIds: string[]) {
  const service = getServiceClient()
  if (!service || userIds.length === 0) return new Map<string, Record<string, unknown>>()
  const result = await service.from("profiles").select("user_id,email,full_name,first_name,last_name").in("user_id", userIds)
  return new Map((result.data || []).map((profile) => [profile.user_id, profile]))
}

export async function GET(_request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await context.params
  const result = await getWorkspaceAccess(workspaceId)
  if (!result.access) return apiError(result.error || "Unable to load Study members", result.status || 500, result.code || "members_load_failed", currentRequestId)

  const members = await result.access.supabase
    .from("ti_workspace_members")
    .select("id,user_id,role,invited_by,accepted_at,revoked_at,created_at,updated_at")
    .eq("workspace_id", workspaceId)
    .is("revoked_at", null)
    .order("created_at")
  if (members.error) return apiError("Unable to load Study members", 500, "members_load_failed", currentRequestId)
  const profiles = await memberProfiles((members.data || []).map((member) => member.user_id))
  return apiOk({
    members: (members.data || []).map((member) => ({ ...member, profile: profiles.get(member.user_id) || null })),
    current_role: result.access.role,
  }, 200, currentRequestId)
}

export async function POST(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await context.params
  const result = await getWorkspaceAccess(workspaceId, ["owner", "admin"])
  if (!result.access) return apiError(result.error || "Unable to add Study member", result.status || 500, result.code || "member_add_failed", currentRequestId)
  const body = await request.json().catch(() => null) as { email?: unknown; user_id?: unknown; role?: unknown } | null
  if (!body) return apiError("Request body must be valid JSON", 400, "invalid_json", currentRequestId)
  const role = typeof body.role === "string" && ASSIGNABLE_ROLES.has(body.role as WorkspaceRole) ? body.role as WorkspaceRole : null
  if (!role) return apiError("Choose editor, reviewer, viewer, or admin", 400, "invalid_workspace_role", currentRequestId)

  let memberUserId = typeof body.user_id === "string" && UUID_PATTERN.test(body.user_id) ? body.user_id : ""
  if (!memberUserId && typeof body.email === "string" && body.email.trim()) {
    const service = getServiceClient()
    if (!service) return apiError("Member lookup is unavailable", 503, "member_lookup_unavailable", currentRequestId)
    const profile = await service.from("profiles").select("user_id").ilike("email", body.email.trim()).maybeSingle()
    memberUserId = profile.data?.user_id || ""
  }
  if (!memberUserId) return apiError("No registered QSARify user matches that account", 404, "member_not_found", currentRequestId)
  if (memberUserId === result.access.workspace.user_id) return apiError("The Study owner role cannot be reassigned", 409, "owner_role_immutable", currentRequestId)

  const membership = await result.access.supabase.from("ti_workspace_members").upsert({
    workspace_id: workspaceId,
    user_id: memberUserId,
    role,
    invited_by: result.access.user.id,
    accepted_at: new Date().toISOString(),
    revoked_at: null,
  }, { onConflict: "workspace_id,user_id" }).select("id,user_id,role,accepted_at,created_at,updated_at").single()
  if (membership.error || !membership.data) return apiError("Unable to add Study member", 500, "member_add_failed", currentRequestId)
  return apiOk({ member: membership.data }, 201, currentRequestId)
}

export async function PATCH(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await context.params
  const result = await getWorkspaceAccess(workspaceId, ["owner", "admin"])
  if (!result.access) return apiError(result.error || "Unable to update Study member", result.status || 500, result.code || "member_update_failed", currentRequestId)
  const body = await request.json().catch(() => null) as { member_id?: unknown; role?: unknown } | null
  const memberId = typeof body?.member_id === "string" && UUID_PATTERN.test(body.member_id) ? body.member_id : ""
  const role = typeof body?.role === "string" && ASSIGNABLE_ROLES.has(body.role as WorkspaceRole) ? body.role as WorkspaceRole : null
  if (!memberId || !role) return apiError("Valid member and role are required", 400, "invalid_member_update", currentRequestId)
  const current = await result.access.supabase.from("ti_workspace_members").select("id,user_id,role").eq("id", memberId).eq("workspace_id", workspaceId).maybeSingle()
  if (!current.data) return apiError("Study member not found", 404, "member_not_found", currentRequestId)
  if (current.data.role === "owner" || current.data.user_id === result.access.workspace.user_id) return apiError("The Study owner role cannot be changed", 409, "owner_role_immutable", currentRequestId)
  const updated = await result.access.supabase.from("ti_workspace_members").update({ role }).eq("id", memberId).eq("workspace_id", workspaceId).select("id,user_id,role,accepted_at,created_at,updated_at").single()
  if (updated.error || !updated.data) return apiError("Unable to update Study member", 500, "member_update_failed", currentRequestId)
  return apiOk({ member: updated.data }, 200, currentRequestId)
}

export async function DELETE(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await context.params
  const result = await getWorkspaceAccess(workspaceId, ["owner", "admin"])
  if (!result.access) return apiError(result.error || "Unable to remove Study member", result.status || 500, result.code || "member_remove_failed", currentRequestId)
  const body = await request.json().catch(() => null) as { member_id?: unknown } | null
  const memberId = typeof body?.member_id === "string" && UUID_PATTERN.test(body.member_id) ? body.member_id : ""
  if (!memberId) return apiError("Valid member ID is required", 400, "invalid_member_id", currentRequestId)
  const current = await result.access.supabase.from("ti_workspace_members").select("id,user_id,role").eq("id", memberId).eq("workspace_id", workspaceId).maybeSingle()
  if (!current.data) return apiError("Study member not found", 404, "member_not_found", currentRequestId)
  if (current.data.role === "owner" || current.data.user_id === result.access.workspace.user_id) return apiError("The Study owner cannot be removed", 409, "owner_role_immutable", currentRequestId)
  const removed = await result.access.supabase.from("ti_workspace_members").update({ revoked_at: new Date().toISOString() }).eq("id", memberId).eq("workspace_id", workspaceId)
  if (removed.error) return apiError("Unable to remove Study member", 500, "member_remove_failed", currentRequestId)
  return apiOk({ removed: true, member_id: memberId }, 200, currentRequestId)
}
