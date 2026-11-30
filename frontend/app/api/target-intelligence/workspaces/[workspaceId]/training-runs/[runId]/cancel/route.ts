import { NextResponse } from "next/server"
import { getWorkspaceAccess } from "@/lib/target-intelligence/workspace-server"

export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f-]{36}$/i

export async function POST(_request: Request, { params }: { params: Promise<{ workspaceId: string; runId: string }> }) {
  const { workspaceId, runId } = await params
  if (!UUID.test(workspaceId) || !UUID.test(runId)) return NextResponse.json({ error: "Invalid workspace or run ID" }, { status: 400 })
  const access = await getWorkspaceAccess(workspaceId, ["owner", "admin", "editor"])
  if (!access.access) return NextResponse.json({ error: access.error || "Training access denied", code: access.code }, { status: access.status || 500 })
  const current = await access.access.supabase.from("ti_training_runs").select("id,status").eq("id", runId).eq("workspace_id", workspaceId).maybeSingle()
  if (current.error) return NextResponse.json({ error: "Unable to load training run" }, { status: 500 })
  if (!current.data) return NextResponse.json({ error: "Training run not found" }, { status: 404 })
  const cancellable = ["queued", "validating", "training", "evaluating", "cancelling"].includes(current.data.status)
  if (!cancellable) return NextResponse.json({ error: "Training run is already terminal" }, { status: 409 })
  const update = await access.access.supabase.from("ti_training_runs").update(current.data.status === "queued" ? { status: "cancelled", progress_stage: "cancelled", cancel_requested: true, completed_at: new Date().toISOString() } : { status: "cancelling", progress_stage: "cancelling", cancel_requested: true }).eq("id", runId).select("id,status,progress_stage,cancel_requested").single()
  if (update.error || !update.data) return NextResponse.json({ error: "Unable to cancel training run" }, { status: 500 })
  return NextResponse.json({ run: update.data })
}
