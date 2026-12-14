import { NextResponse } from "next/server"
import { apiError, apiOk, requestId } from "@/lib/target-intelligence/api-response"
import { MAX_TARGETS_PER_STUDY } from "@/lib/target-intelligence/workspace-contracts"
import { getAuthenticatedContext, isWorkspaceV2Enabled, targetDisplayName } from "@/lib/target-intelligence/workspace-server"

export const dynamic = "force-dynamic"

type StudyListRow = {
  id: string
  user_id: string
  name: string
  status: string
  original_question: string | null
  last_step: string
  archived_at: string | null
  archive_expires_at: string | null
  created_at: string
  updated_at: string
  last_activity_at: string
  version: number
}
type StudyListTarget = { id: string; workspace_id: string; report_id: string; target_key: string; target_snapshot: unknown; created_at: string }
type StudyListStatus = { workspace_id: string; status: string; created_at?: string }
type StudyListMembership = { workspace_id: string; role: string }

async function legacyGet(supabase: Awaited<ReturnType<typeof getAuthenticatedContext>>["supabase"], userId: string) {
  let { data: workspace, error } = await supabase
    .from("ti_workspaces")
    .select("id, name, status, created_at, updated_at")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) return NextResponse.json({ error: "Unable to load QSAR Study Workspace" }, { status: 500 })
  if (!workspace) {
    const created = await supabase
      .from("ti_workspaces")
      .insert({ user_id: userId, name: "QSAR Study Workspace", status: "draft" })
      .select("id, name, status, created_at, updated_at")
      .single()
    if (created.error || !created.data) return NextResponse.json({ error: "Unable to create QSAR Study Workspace" }, { status: 500 })
    workspace = created.data
  }

  const targets = await supabase
    .from("ti_workspace_targets")
    .select("id, workspace_id, report_id, target_key, target_snapshot, created_at, updated_at")
    .eq("workspace_id", workspace.id)
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
  if (targets.error) return NextResponse.json({ error: "Unable to load study targets" }, { status: 500 })
  return NextResponse.json({ workspace, targets: targets.data || [], workspace_v2: false })
}

function latestStatus(rows: Array<{ workspace_id: string; status: string; created_at?: string }> | null, workspaceId: string) {
  return rows?.find((row) => row.workspace_id === workspaceId)?.status || "not_started"
}

async function latestTrainingStatuses(supabase: Awaited<ReturnType<typeof getAuthenticatedContext>>["supabase"], ids: string[]) {
  const remaining = new Set(ids)
  const statuses = new Map<string, string>()
  // Match Study detail's root order. Drop resolved Studies between pages so a
  // busy Study cannot crowd out another Study or force a scan of its history.
  while (remaining.size) {
    const before = remaining.size
    const { data, error } = await supabase.from("ti_training_runs").select("workspace_id,status")
      .in("workspace_id", [...remaining]).is("parent_run_id", null).in("execution_scope", ["parent", "single"])
      .order("queued_at", { ascending: false }).order("id").limit(100)
    if (error || !Array.isArray(data)) break
    if (data.length === 0) {
      // Only a successful empty batch confirms that no eligible roots exist.
      for (const id of remaining) statuses.set(id, "not_started")
      break
    }
    for (const row of data) {
      if (remaining.delete(row.workspace_id)) statuses.set(row.workspace_id, row.status)
    }
    if (remaining.size === before) break
  }
  return statuses
}

export async function GET() {
  const currentRequestId = requestId()
  const { supabase, user } = await getAuthenticatedContext()
  if (!user) return apiError("Authentication is required for a QSAR Study Workspace", 401, "auth_required", currentRequestId)

  if (!await isWorkspaceV2Enabled(supabase)) return legacyGet(supabase, user.id)

  const studiesResult = await supabase
    .from("ti_workspaces")
    .select("id,user_id,name,status,original_question,last_step,archived_at,archive_expires_at,created_at,updated_at,last_activity_at,version")
    .is("deleted_at", null)
    .order("last_activity_at", { ascending: false })
    .limit(100)
  if (studiesResult.error) return apiError("Unable to load Studies", 503, "workspace_schema_unavailable", currentRequestId)

  const studies = (studiesResult.data || []) as StudyListRow[]
  const ids = studies.map((study) => study.id)
  if (ids.length === 0) return apiOk({ workspaces: [], workspace: null, targets: [], workspace_v2: true }, 200, currentRequestId)

  const [targetsResult, datasetsResult, trainingStatuses, deploymentsResult, membershipsResult] = await Promise.all([
    supabase.from("ti_workspace_targets").select("id,workspace_id,report_id,target_key,target_snapshot,created_at").in("workspace_id", ids).order("created_at", { ascending: true }),
    supabase.from("ti_training_datasets").select("workspace_id,status,created_at").in("workspace_id", ids).order("created_at", { ascending: false }),
    latestTrainingStatuses(supabase, ids),
    supabase.from("ti_model_deployments").select("workspace_id,status,created_at").in("workspace_id", ids).order("created_at", { ascending: false }),
    supabase.from("ti_workspace_members").select("workspace_id,role").eq("user_id", user.id).in("workspace_id", ids).not("accepted_at", "is", null).is("revoked_at", null),
  ])

  const targets = (targetsResult.data || []) as StudyListTarget[]
  const datasetStatuses = (datasetsResult.data || []) as StudyListStatus[]
  const deploymentStatuses = (deploymentsResult.data || []) as StudyListStatus[]
  const membershipMap = new Map((membershipsResult.data || [] as StudyListMembership[]).map((membership: StudyListMembership) => [membership.workspace_id, membership.role]))
  const workspaces = studies.map((study: StudyListRow) => {
    const studyTargets = targets.filter((target) => target.workspace_id === study.id)
    return {
      ...study,
      role: study.user_id === user.id ? "owner" : membershipMap.get(study.id) || "viewer",
      target_count: studyTargets.length,
      target_names: studyTargets.slice(0, MAX_TARGETS_PER_STUDY).map((target) => targetDisplayName(target.target_snapshot)),
      dataset_status: latestStatus(datasetStatuses, study.id),
      training_status: trainingStatuses.get(study.id) || "unavailable",
      deployment_status: latestStatus(deploymentStatuses, study.id),
    }
  })
  const active = workspaces.find((study) => study.status !== "archived") || workspaces[0] || null
  const activeTargets = active ? targets.filter((target) => target.workspace_id === active.id) : []

  return apiOk({ workspaces, workspace: active, targets: activeTargets, workspace_v2: true }, 200, currentRequestId)
}

export async function POST(request: Request) {
  const currentRequestId = requestId()
  const { supabase, user } = await getAuthenticatedContext()
  if (!user) return apiError("Authentication is required for a QSAR Study Workspace", 401, "auth_required", currentRequestId)

  const body = await request.json().catch(() => null) as { name?: unknown; original_question?: unknown } | null
  if (!body) return apiError("Request body must be valid JSON", 400, "invalid_json", currentRequestId)
  const name = typeof body.name === "string" ? body.name.trim() : "QSAR Study"
  const originalQuestion = typeof body.original_question === "string" ? body.original_question.trim() : ""
  if (!name || name.length > 200) return apiError("Study name must contain 1-200 characters", 400, "invalid_study_name", currentRequestId)
  if (originalQuestion.length > 10000) return apiError("Original research question exceeds 10,000 characters", 400, "invalid_question", currentRequestId)

  const v2Enabled = await isWorkspaceV2Enabled(supabase)
  const insert = v2Enabled
    ? { user_id: user.id, name, status: "draft", original_question: originalQuestion || null, last_step: "overview", last_activity_at: new Date().toISOString() }
    : { user_id: user.id, name, status: "draft" }
  const selection = v2Enabled
    ? "id,user_id,name,status,original_question,last_step,archived_at,archive_expires_at,created_at,updated_at,last_activity_at,version"
    : "id,name,status,created_at,updated_at"
  const created = await supabase.from("ti_workspaces").insert(insert).select(selection).single()
  if (created.error || !created.data) return apiError("Unable to create Study", 500, "workspace_create_failed", currentRequestId)
  return apiOk({ workspace: created.data, workspace_v2: v2Enabled }, 201, currentRequestId)
}
