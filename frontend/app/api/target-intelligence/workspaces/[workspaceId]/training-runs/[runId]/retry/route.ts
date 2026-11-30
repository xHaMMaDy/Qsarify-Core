import { NextResponse } from "next/server"
import { getWorkspaceAccess } from "@/lib/target-intelligence/workspace-server"

export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f-]{36}$/i

export async function POST(_request: Request, { params }: { params: Promise<{ workspaceId: string; runId: string }> }) {
  const { workspaceId, runId } = await params
  if (!UUID.test(workspaceId) || !UUID.test(runId)) return NextResponse.json({ error: "Invalid workspace or run ID" }, { status: 400 })
  const access = await getWorkspaceAccess(workspaceId, ["owner", "admin", "editor"])
  if (!access.access) return NextResponse.json({ error: access.error || "Training access denied", code: access.code }, { status: access.status || 500 })
  const current = await access.access.supabase.from("ti_training_runs").select("id,status,attempt_count,max_attempts").eq("id", runId).eq("workspace_id", workspaceId).maybeSingle()
  if (current.error || !current.data) return NextResponse.json({ error: "Training run not found" }, { status: 404 })
  if (!["failed", "expired", "cancelled"].includes(current.data.status)) return NextResponse.json({ error: "Only failed, expired, or cancelled runs can be retried" }, { status: 409 })
  if (Number(current.data.attempt_count || 0) >= Number(current.data.max_attempts || 3)) return NextResponse.json({ error: "Retry limit reached for this run" }, { status: 429 })
  const update = await access.access.supabase.from("ti_training_runs").update({ status: "queued", progress_stage: "queued", progress_percent: 0, attempt_count: Number(current.data.attempt_count || 0) + 1, cancel_requested: false, last_error: null, completed_at: null, expires_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString() }).eq("id", runId).select("id,status,progress_stage,progress_percent,attempt_count,max_attempts,expires_at").single()
  if (update.error || !update.data) return NextResponse.json({ error: "Unable to retry training run" }, { status: 500 })
  return NextResponse.json({ run: update.data }, { status: 202 })
}
