import { publishedHistory } from "@/lib/workspace-publication"
import { apiError, apiOk, requestId } from "@/lib/target-intelligence/api-response"
import { isStudyStep } from "@/lib/target-intelligence/workspace-contracts"
import { getWorkspaceAccess, targetDisplayName } from "@/lib/target-intelligence/workspace-server"
import { getAuthenticatedContext, isWorkspaceV2Enabled } from "@/lib/target-intelligence/workspace-server"

export const dynamic = "force-dynamic"

type DetailTarget = { id: string; workspace_id: string; report_id: string; target_key: string; target_snapshot: unknown; added_by: string | null; created_at: string }

async function legacyDetail(workspaceId: string, currentRequestId: string) {
  const { supabase, user } = await getAuthenticatedContext()
  if (!user) return apiError("Authentication is required", 401, "auth_required", currentRequestId)
  const workspace = await supabase.from("ti_workspaces").select("id,user_id,name,status,created_at,updated_at").eq("id", workspaceId).eq("user_id", user.id).maybeSingle()
  if (workspace.error) return apiError("Unable to load Study", 500, "workspace_load_failed", currentRequestId)
  if (!workspace.data) return apiError("Study not found", 404, "workspace_not_found", currentRequestId)
  const targets = await supabase.from("ti_workspace_targets").select("id,workspace_id,report_id,target_key,target_snapshot,created_at").eq("workspace_id", workspaceId).eq("user_id", user.id).order("created_at")
  if (targets.error) return apiError("Unable to load Study targets", 500, "target_list_failed", currentRequestId)
  const normalizedWorkspace = { ...workspace.data, original_question: null, last_step: "overview", archived_at: null, archive_expires_at: null, last_activity_at: workspace.data.updated_at, version: 1 }
  const targetRows = (targets.data || []) as Array<{ id: string; workspace_id: string; report_id: string; target_key: string; target_snapshot: unknown; created_at: string }>
  return apiOk({ workspace: normalizedWorkspace, role: "owner", targets: targetRows, members: [], summary: { target_count: targetRows.length, target_names: targetRows.map((target) => targetDisplayName(target.target_snapshot)), dataset_count: 0, training_run_count: 0, model_candidate_count: 0, deployment_count: 0, latest_dataset_status: "not_started", latest_training_status: "not_started", latest_deployment_status: "not_started" }, workspace_v2: false }, 200, currentRequestId)
}

export async function GET(_request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await context.params
  const contextResult = await getAuthenticatedContext()
  if (!contextResult.user) return apiError("Authentication is required", 401, "auth_required", currentRequestId)
  if (!await isWorkspaceV2Enabled(contextResult.supabase)) return legacyDetail(workspaceId, currentRequestId)
  const result = await getWorkspaceAccess(workspaceId)
  if (!result.access) return apiError(result.error || "Unable to load Study", result.status || 500, result.code || "workspace_load_failed", currentRequestId)
  const { supabase, workspace, role } = result.access

  const [targets, members, datasets, runs, artifacts, deployments, audit] = await Promise.all([
    supabase.from("ti_workspace_targets").select("id,workspace_id,report_id,target_key,target_snapshot,added_by,created_at").eq("workspace_id", workspaceId).order("created_at"),
    supabase.from("ti_workspace_members").select("id,user_id,role,accepted_at,revoked_at,created_at").eq("workspace_id", workspaceId).is("revoked_at", null).order("created_at"),
    supabase.from("ti_training_datasets").select("id,status,record_count,dataset_version,workspace_target_id,created_at").eq("workspace_id", workspaceId).order("created_at", { ascending: false }),
    supabase.from("ti_training_runs").select("id,status", { count: "exact" }).eq("workspace_id", workspaceId).is("parent_run_id", null).in("execution_scope", ["parent", "single"]).order("queued_at", { ascending: false }).order("id").limit(1),
    publishedHistory(supabase, workspaceId, result.access.user.id, true).catch(() => null),
    supabase.from("ti_model_deployments").select("id,status,name,task_type,architecture,created_at").eq("workspace_id", workspaceId).order("created_at", { ascending: false }),
    supabase.from("ti_audit_events").select("id,event_type,details,actor_user_id,created_at").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(25),
  ])

  if (!artifacts || runs.error) return apiError("Unable to verify Study training history", 500, "training_history_failed", currentRequestId)
  const targetRows = (targets.data || []) as DetailTarget[]
  return apiOk({
    workspace,
    role,
    targets: targetRows,
    members: members.data || [],
    audit_events: audit.data || [],
    summary: {
      target_count: targetRows.length,
      target_names: targetRows.map((target) => targetDisplayName(target.target_snapshot)),
      dataset_count: datasets.data?.length || 0,
      training_run_count: runs.count || 0,
      model_candidate_count: artifacts.length,
      deployment_count: deployments.data?.length || 0,
      latest_dataset_status: datasets.data?.[0]?.status || "not_started",
      latest_training_status: runs.data?.[0]?.status || "not_started",
      latest_deployment_status: deployments.data?.[0]?.status || "not_started",
    },
  }, 200, currentRequestId)
}

export async function PATCH(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await context.params
  const result = await getWorkspaceAccess(workspaceId, ["owner", "admin", "editor"])
  if (!result.access) return apiError(result.error || "Unable to update Study", result.status || 500, result.code || "workspace_update_failed", currentRequestId)

  const body = await request.json().catch(() => null) as { name?: unknown; original_question?: unknown; last_step?: unknown } | null
  if (!body) return apiError("Request body must be valid JSON", 400, "invalid_json", currentRequestId)
  const patch: Record<string, unknown> = { last_activity_at: new Date().toISOString(), version: result.access.workspace.version + 1 }
  if ("name" in body) {
    const name = typeof body.name === "string" ? body.name.trim() : ""
    if (!name || name.length > 200) return apiError("Study name must contain 1-200 characters", 400, "invalid_study_name", currentRequestId)
    patch.name = name
  }
  if ("original_question" in body) {
    const question = typeof body.original_question === "string" ? body.original_question.trim() : ""
    if (question.length > 10000) return apiError("Research question exceeds 10,000 characters", 400, "invalid_question", currentRequestId)
    patch.original_question = question || null
  }
  if ("last_step" in body) {
    const step = typeof body.last_step === "string" ? body.last_step : ""
    if (!isStudyStep(step)) return apiError("Unknown Study step", 400, "invalid_study_step", currentRequestId)
    patch.last_step = step
  }
  if (Object.keys(patch).length === 2) return apiError("No editable Study fields supplied", 400, "empty_patch", currentRequestId)

  const updated = await result.access.supabase
    .from("ti_workspaces")
    .update(patch)
    .eq("id", workspaceId)
    .select("id,user_id,name,status,original_question,last_step,archived_at,archive_expires_at,created_at,updated_at,last_activity_at,version")
    .single()
  if (updated.error || !updated.data) return apiError("Unable to update Study", 500, "workspace_update_failed", currentRequestId)
  return apiOk({ workspace: updated.data }, 200, currentRequestId)
}

export async function DELETE(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await context.params
  const result = await getWorkspaceAccess(workspaceId, ["owner", "admin"])
  if (!result.access) return apiError(result.error || "Unable to delete Study", result.status || 500, result.code || "workspace_delete_failed", currentRequestId)
  if (result.access.workspace.status !== "archived") return apiError("Archive this Study before deleting it", 409, "archive_required", currentRequestId)
  const body = await request.json().catch(() => null) as { confirm_delete?: unknown; name?: unknown } | null
  if (body?.confirm_delete !== true || body.name !== result.access.workspace.name) {
    return apiError("Study name confirmation is required for permanent deletion", 409, "deletion_confirmation_required", currentRequestId)
  }
  const deleted = await result.access.supabase.from("ti_workspaces").delete().eq("id", workspaceId)
  if (deleted.error) return apiError("Unable to delete Study", 500, "workspace_delete_failed", currentRequestId)
  return apiOk({ deleted: true, workspace_id: workspaceId }, 200, currentRequestId)
}
