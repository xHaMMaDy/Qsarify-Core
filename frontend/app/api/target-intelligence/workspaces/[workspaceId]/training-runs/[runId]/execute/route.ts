import { RUN_SELECT, isRoot, validChildren } from "@/lib/workspace-publication"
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
  const { data: run, error } = await access.access.supabase.from("ti_training_runs").select(RUN_SELECT)
    .eq("id", runId).eq("workspace_id", workspaceId).maybeSingle()
  if (error) return NextResponse.json({ error: "Unable to verify training run" }, { status: 500 })
  if (!run) return NextResponse.json({ error: "Training run not found" }, { status: 404 })
  const body = await request.json().catch(() => null)
  if (!isRoot(run) || !Number.isInteger(body?.attempt_count) || body.attempt_count !== run.attempt_count)
    return NextResponse.json({ error: "Refresh the Study to act on the current training attempt" }, { status: 409 })
  if (run.user_id !== access.access.user.id || run.status !== "queued" || run.cancel_requested !== false
      || !(Date.parse(run.expires_at) > Date.now()))
    return NextResponse.json({ error: "Only a current queued run can start" }, { status: 409 })
  if (run.execution_scope === "parent") {
    const children = await access.access.supabase.from("ti_training_runs").select(RUN_SELECT)
      .eq("parent_run_id", run.id).eq("workspace_id", workspaceId)
    if (children.error || !children.data || !validChildren(run, children.data)
        || children.data.some(child => child.status !== "queued" || child.cancel_requested !== false
          || !(Date.parse(child.expires_at) > Date.now())))
      return NextResponse.json({ error: "Training scopes are unavailable or no longer queued" }, { status: 409 })
  }
  const upstream = await fetch(getFlaskUrl("/api/target-intelligence/training-run-execute"), { method: "POST", headers: await getFlaskHeaders(request, "application/json"), body: JSON.stringify({ run_id: runId, workspace_id: workspaceId, attempt_count: run.attempt_count, confirm_training: true }), cache: "no-store", signal: request.signal })
  const payload = await upstream.json().catch(() => ({}))
  return NextResponse.json(payload, { status: upstream.status })
}
