import { NextRequest, NextResponse } from "next/server"
import { getFlaskHeaders, getFlaskUrl } from "@/lib/flask-proxy"
import { getWorkspaceAccess } from "@/lib/target-intelligence/workspace-server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f-]{36}$/i

export async function POST(request: NextRequest, { params }: { params: Promise<{ workspaceId: string; datasetId: string }> }) {
  const { workspaceId, datasetId } = await params
  if (!UUID.test(workspaceId) || !UUID.test(datasetId)) return NextResponse.json({ error: "Invalid workspace or dataset ID" }, { status: 400 })
  const access = await getWorkspaceAccess(workspaceId, ["owner", "admin", "editor"])
  if (!access.access) return NextResponse.json({ error: access.error || "Dataset access denied" }, { status: access.status || 500 })
  const supabase = access.access.supabase
  const dataset = await supabase.from("ti_training_datasets").select("id, workspace_id, workspace_target_id, records, collection_config, status").eq("id", datasetId).eq("workspace_id", workspaceId).maybeSingle()
  if (dataset.error) return NextResponse.json({ error: "Unable to load dataset" }, { status: 500 })
  if (!dataset.data) return NextResponse.json({ error: "Dataset not found" }, { status: 404 })
  const response = await fetch(getFlaskUrl("/api/target-intelligence/dataset-curate"), {
    method: "POST",
    headers: await getFlaskHeaders(request, "application/json"),
    body: JSON.stringify({
      records: dataset.data.records,
      collection_config: dataset.data.collection_config,
      workspace_target_id: dataset.data.workspace_target_id,
    }),
    cache: "no-store",
    signal: request.signal,
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) return NextResponse.json(payload, { status: response.status })
  const update = await supabase.from("ti_training_datasets").update({ status: "curated", curated_records: payload.records, curation_summary: payload.summary }).eq("id", datasetId).select("id, workspace_id, workspace_target_id, dataset_version, status, record_count, curation_summary, created_at, updated_at").single()
  if (update.error || !update.data) return NextResponse.json({ error: "Unable to persist curation output" }, { status: 500 })
  return NextResponse.json({ dataset: update.data })
}
