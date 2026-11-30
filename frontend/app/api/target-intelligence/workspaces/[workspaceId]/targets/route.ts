import { createHash } from "node:crypto"
import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { apiError, apiOk, requestId } from "@/lib/target-intelligence/api-response"
import { MAX_TARGETS_PER_STUDY } from "@/lib/target-intelligence/workspace-contracts"
import { getWorkspaceAccess, isWorkspaceV2Enabled, recordWorkspaceAudit, UUID_PATTERN } from "@/lib/target-intelligence/workspace-server"

export const dynamic = "force-dynamic"

type AddTargetBody = {
  report_id?: unknown
  target_snapshot?: unknown
  cross_run_decision?: unknown
}

type ExistingTarget = { id: string; workspace_id: string; report_id: string; target_key: string; target_snapshot: unknown; created_at: string }

function targetIdentity(snapshot: Record<string, unknown>) {
  const canonicalName = typeof snapshot.canonical_name === "string" ? snapshot.canonical_name.trim() : ""
  const identifiers = snapshot.identifiers && typeof snapshot.identifiers === "object" ? snapshot.identifiers as Record<string, unknown> : {}
  const uniprot = typeof identifiers.uniprot === "string" ? identifiers.uniprot.trim().toUpperCase() : ""
  return { canonicalName, uniprot, targetKey: uniprot || canonicalName }
}

function findReportTarget(report: unknown, canonicalName: string, uniprot: string) {
  const reportTargets = (report as { targets?: Array<Record<string, unknown>> } | null)?.targets || []
  return reportTargets.find((candidate) => {
    const identifiers = candidate.identifiers && typeof candidate.identifiers === "object" ? candidate.identifiers as Record<string, unknown> : {}
    return (uniprot && typeof identifiers.uniprot === "string" && identifiers.uniprot.toUpperCase() === uniprot)
      || candidate.canonical_name === canonicalName
  })
}

export async function POST(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await context.params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return apiError("Authentication is required to add Study targets", 401, "auth_required", currentRequestId)
  if (!UUID_PATTERN.test(workspaceId)) return apiError("Invalid Study ID", 400, "invalid_workspace_id", currentRequestId)

  const body = await request.json().catch(() => null) as AddTargetBody | null
  if (!body) return apiError("Request body must be valid JSON", 400, "invalid_json", currentRequestId)
  const reportId = typeof body.report_id === "string" && UUID_PATTERN.test(body.report_id) ? body.report_id : ""
  if (!reportId || !body.target_snapshot || typeof body.target_snapshot !== "object" || Array.isArray(body.target_snapshot)) {
    return apiError("A saved report and target snapshot are required", 400, "invalid_target_snapshot", currentRequestId)
  }
  const requestedSnapshot = body.target_snapshot as Record<string, unknown>
  const { canonicalName, uniprot, targetKey } = targetIdentity(requestedSnapshot)
  if (!canonicalName || canonicalName.length > 300 || !targetKey) return apiError("Target snapshot has no valid identity", 400, "invalid_target_identity", currentRequestId)

  const v2Enabled = await isWorkspaceV2Enabled(supabase)
  if (!v2Enabled) {
    const workspace = await supabase.from("ti_workspaces").select("id").eq("id", workspaceId).eq("user_id", user.id).maybeSingle()
    if (workspace.error) return NextResponse.json({ error: "Unable to verify workspace ownership" }, { status: 500 })
    if (!workspace.data) return NextResponse.json({ error: "Workspace not found" }, { status: 404 })
    const report = await supabase.from("ti_reports").select("id,report").eq("id", reportId).eq("user_id", user.id).maybeSingle()
    if (!report.data) return NextResponse.json({ error: "Saved report not found" }, { status: 404 })
    const matching = findReportTarget(report.data.report, canonicalName, uniprot)
    if (!matching) return NextResponse.json({ error: "Target is not present in the saved report" }, { status: 400 })
    const inserted = await supabase.from("ti_workspace_targets").upsert({ workspace_id: workspaceId, user_id: user.id, report_id: reportId, target_key: targetKey, target_snapshot: matching }, { onConflict: "workspace_id,target_key" }).select("id,workspace_id,report_id,target_key,target_snapshot,created_at,updated_at").single()
    if (inserted.error || !inserted.data) return NextResponse.json({ error: "Unable to add target to study list" }, { status: 500 })
    return NextResponse.json({ target: inserted.data }, { status: 201 })
  }

  const accessResult = await getWorkspaceAccess(workspaceId, ["owner", "admin", "editor"])
  if (!accessResult.access) return apiError(accessResult.error || "Unable to access Study", accessResult.status || 500, accessResult.code || "workspace_access_failed", currentRequestId)
  if (accessResult.access.workspace.status === "archived") return apiError("Restore this Study before adding targets", 409, "workspace_archived", currentRequestId)

  const reportResult = await supabase.from("ti_reports").select("id,run_id,user_id,report").eq("id", reportId).eq("user_id", user.id).maybeSingle()
  if (reportResult.error) return apiError("Unable to verify report ownership", 500, "report_lookup_failed", currentRequestId)
  if (!reportResult.data) return apiError("Saved report not found", 404, "report_not_found", currentRequestId)
  const matching = findReportTarget(reportResult.data.report, canonicalName, uniprot)
  if (!matching) return apiError("Target is not present in the saved report", 400, "target_not_in_report", currentRequestId)

  const existing = await supabase.from("ti_workspace_targets").select("id,workspace_id,report_id,target_key,target_snapshot,created_at").eq("workspace_id", workspaceId).eq("target_key", targetKey).maybeSingle()
  if (existing.data) return apiOk({ target: existing.data as ExistingTarget, already_added: true }, 200, currentRequestId)
  const currentTargets = await supabase.from("ti_workspace_targets").select("id,report_id").eq("workspace_id", workspaceId)
  if (currentTargets.error) return apiError("Unable to inspect Study targets", 500, "target_list_failed", currentRequestId)
  if ((currentTargets.data?.length || 0) >= MAX_TARGETS_PER_STUDY) {
    return apiError("This Study has reached its 20-target limit. Create a separate Study for the next compatible investigation.", 409, "study_target_limit", currentRequestId)
  }

  const existingRunRows = (currentTargets.data || []) as Array<{ id: string; report_id: string }>
  const isCrossRun = existingRunRows.some((target: { id: string; report_id: string }) => target.report_id !== reportId)
  const decision = body.cross_run_decision === "add_to_current" || body.cross_run_decision === "create_new" ? body.cross_run_decision : null
  if (isCrossRun && !decision) {
    return apiError("This target comes from a different research run. Choose whether to add it to this Study or create a new Study.", 409, "cross_run_decision_required", currentRequestId, {
      workspace_id: workspaceId,
      workspace_name: accessResult.access.workspace.name,
      source_report_id: reportId,
      source_question: (reportResult.data.report as { query?: { question?: string } })?.query?.question || null,
    })
  }
  if (decision === "create_new") {
    return apiError("Create the new Study, then add this target to it.", 409, "create_new_study_required", currentRequestId)
  }

  const insertResult = await supabase.from("ti_workspace_targets").insert({
    workspace_id: workspaceId,
    user_id: accessResult.access.workspace.user_id,
    report_id: reportId,
    target_key: targetKey,
    target_snapshot: matching,
    added_by: user.id,
  }).select("id,workspace_id,report_id,target_key,target_snapshot,added_by,created_at,updated_at").single()
  if (insertResult.error || !insertResult.data) return apiError("Unable to add target to Study", 500, "target_add_failed", currentRequestId)

  const sourceSnapshotHash = createHash("sha256").update(JSON.stringify({ run_id: reportResult.data.run_id, report_id: reportId, target: matching })).digest("hex")
  const provenance = await supabase.from("ti_workspace_target_sources").insert({
    workspace_target_id: insertResult.data.id,
    workspace_id: workspaceId,
    run_id: reportResult.data.run_id,
    report_id: reportId,
    source_snapshot_hash: sourceSnapshotHash,
    added_by: user.id,
    decision: isCrossRun ? "add_to_current" : "same_run",
  })
  if (provenance.error) {
    await supabase.from("ti_workspace_targets").delete().eq("id", insertResult.data.id).eq("workspace_id", workspaceId)
    return apiError("Unable to preserve target source provenance", 500, "target_provenance_failed", currentRequestId)
  }

  await supabase.from("ti_workspaces").update({ last_activity_at: new Date().toISOString() }).eq("id", workspaceId)
  await recordWorkspaceAudit(supabase, workspaceId, user.id, "study_target_added", { target_id: insertResult.data.id, report_id: reportId, cross_run: isCrossRun })
  return apiOk({ target: insertResult.data, cross_run: isCrossRun }, 201, currentRequestId)
}

export async function DELETE(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await context.params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return apiError("Authentication is required to remove Study targets", 401, "auth_required", currentRequestId)
  const body = await request.json().catch(() => null) as { target_id?: unknown } | null
  const targetId = typeof body?.target_id === "string" && UUID_PATTERN.test(body.target_id) ? body.target_id : ""
  if (!targetId) return apiError("Valid target ID is required", 400, "invalid_target_id", currentRequestId)

  const v2Enabled = await isWorkspaceV2Enabled(supabase)
  if (!v2Enabled) {
    const removed = await supabase.from("ti_workspace_targets").delete().eq("id", targetId).eq("workspace_id", workspaceId).eq("user_id", user.id)
    if (removed.error) return NextResponse.json({ error: "Unable to remove study target" }, { status: 500 })
    return NextResponse.json({ removed: true })
  }

  const accessResult = await getWorkspaceAccess(workspaceId, ["owner", "admin", "editor"])
  if (!accessResult.access) return apiError(accessResult.error || "Unable to access Study", accessResult.status || 500, accessResult.code || "workspace_access_failed", currentRequestId)
  if (accessResult.access.workspace.status === "archived") return apiError("Restore this Study before removing targets", 409, "workspace_archived", currentRequestId)
  const removed = await supabase.from("ti_workspace_targets").delete().eq("id", targetId).eq("workspace_id", workspaceId)
  if (removed.error) return apiError("Unable to remove Study target", 500, "target_remove_failed", currentRequestId)
  await recordWorkspaceAudit(supabase, workspaceId, user.id, "study_target_removed", { target_id: targetId })
  return apiOk({ removed: true, target_id: targetId }, 200, currentRequestId)
}
