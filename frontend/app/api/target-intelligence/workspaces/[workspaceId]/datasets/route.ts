import { NextResponse } from "next/server"
import { getWorkspaceAccess } from "@/lib/target-intelligence/workspace-server"

export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f-]{36}$/i
const MAX_RECORDS = 50000

export async function GET(_request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await context.params
  const access = await getWorkspaceAccess(workspaceId)
  if (!access.access) return NextResponse.json({ error: access.error || "Dataset access denied" }, { status: access.status || 500 })
  const { data, error } = await access.access.supabase.from("ti_training_datasets").select("id, workspace_id, workspace_target_id, dataset_version, status, collection_config, record_count, curation_summary, preparation_summary, created_at, updated_at").eq("workspace_id", workspaceId).order("created_at", { ascending: false })
  if (error) return NextResponse.json({ error: "Unable to load workspace datasets" }, { status: 500 })
  return NextResponse.json({ datasets: data || [] })
}

export async function POST(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await context.params
  const access = await getWorkspaceAccess(workspaceId, ["owner", "admin", "editor"])
  if (!access.access) return NextResponse.json({ error: access.error || "Dataset access denied" }, { status: access.status || 500 })
  const supabase = access.access.supabase
  const user = access.access.user
  const body = await request.json().catch(() => null) as { workspace_target_id?: string; records?: unknown; collection_config?: Record<string, unknown> } | null
  if (!body || !UUID.test(body.workspace_target_id || "") || !Array.isArray(body.records) || body.records.length === 0 || body.records.length > MAX_RECORDS) return NextResponse.json({ error: `records must contain 1-${MAX_RECORDS} collected rows` }, { status: 400 })
  if (body.records.some((record) => !record || typeof record !== "object" || Array.isArray(record))) return NextResponse.json({ error: "Every dataset row must be an object" }, { status: 400 })

  const workspace = await supabase.from("ti_workspaces").select("id").eq("id", workspaceId).maybeSingle()
  if (workspace.error) return NextResponse.json({ error: "Unable to verify workspace ownership" }, { status: 500 })
  if (!workspace.data) return NextResponse.json({ error: "Workspace not found" }, { status: 404 })
  const target = await supabase.from("ti_workspace_targets").select("id, workspace_id").eq("id", body.workspace_target_id).eq("workspace_id", workspaceId).maybeSingle()
  if (target.error) return NextResponse.json({ error: "Unable to verify target ownership" }, { status: 500 })
  if (!target.data) return NextResponse.json({ error: "Workspace target not found" }, { status: 404 })
  const latest = await supabase.from("ti_training_datasets").select("dataset_version").eq("workspace_target_id", body.workspace_target_id).order("dataset_version", { ascending: false }).limit(1).maybeSingle()
  const version = Number(latest.data?.dataset_version || 0) + 1
  const { data, error } = await supabase.from("ti_training_datasets").insert({ workspace_id: workspaceId, workspace_target_id: body.workspace_target_id, user_id: user.id, dataset_version: version, status: "collected", collection_config: body.collection_config || {}, record_count: body.records.length, records: body.records }).select("id, workspace_id, workspace_target_id, dataset_version, status, collection_config, record_count, created_at, updated_at").single()
  if (error || !data) return NextResponse.json({ error: "Unable to save collected dataset" }, { status: 500 })
  return NextResponse.json({ dataset: data }, { status: 201 })
}
