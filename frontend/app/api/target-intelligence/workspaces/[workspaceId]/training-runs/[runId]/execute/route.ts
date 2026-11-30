import { NextRequest, NextResponse } from "next/server"
import { getFlaskHeaders, getFlaskUrl } from "@/lib/flask-proxy"
import { getWorkspaceAccess } from "@/lib/target-intelligence/workspace-server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f-]{36}$/i

export async function POST(request: NextRequest, { params }: { params: Promise<{ workspaceId: string; runId: string }> }) {
  const { workspaceId, runId } = await params
  if (!UUID.test(workspaceId) || !UUID.test(runId)) return NextResponse.json({ error: "Invalid workspace or run ID" }, { status: 400 })
  const access = await getWorkspaceAccess(workspaceId, ["owner", "admin", "editor"])
  if (!access.access) return NextResponse.json({ error: access.error || "Training access denied", code: access.code }, { status: access.status || 500 })
  const run = await access.access.supabase.from("ti_training_runs").select("id,status").eq("id", runId).eq("workspace_id", workspaceId).maybeSingle()
  if (run.error) return NextResponse.json({ error: "Unable to verify training run" }, { status: 500 })
  if (!run.data) return NextResponse.json({ error: "Training run not found" }, { status: 404 })
  if (!["queued", "failed"].includes(run.data.status)) return NextResponse.json({ error: `Training run is already ${run.data.status}` }, { status: 409 })
  const upstream = await fetch(getFlaskUrl("/api/target-intelligence/training-run-execute"), { method: "POST", headers: await getFlaskHeaders(request, "application/json"), body: JSON.stringify({ run_id: runId, confirm_training: true }), cache: "no-store", signal: request.signal })
  const payload = await upstream.json().catch(() => ({}))
  return NextResponse.json(payload, { status: upstream.status })
}
