import { RUN_SELECT, isRoot, changeAttempt, visibleRun } from "@/lib/workspace-publication"
import { NextResponse } from "next/server"
import { getWorkspaceAccess } from "@/lib/target-intelligence/workspace-server"

export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f-]{36}$/i

export async function POST(request: Request, { params }: { params: Promise<{ workspaceId: string; runId: string }> }) {
  const { workspaceId, runId } = await params
  if (!UUID.test(workspaceId) || !UUID.test(runId)) return NextResponse.json({ error: "Invalid workspace or run ID" }, { status: 400 })
  const access = await getWorkspaceAccess(workspaceId, ["owner", "admin", "editor"])
  if (!access.access) return NextResponse.json({ error: access.error || "Training access denied", code: access.code }, { status: access.status || 500 })
  const { data: run, error } = await access.access.supabase.from("ti_training_runs").select(RUN_SELECT)
    .eq("id", runId).eq("workspace_id", workspaceId).eq("user_id", access.access.user.id).maybeSingle()
  if (error) return NextResponse.json({ error: "Unable to verify training run" }, { status: 500 })
  if (!run) return NextResponse.json({ error: "Training run not found" }, { status: 404 })
  const body = await request.json().catch(() => null)
  if (!isRoot(run) || !Number.isInteger(body?.attempt_count) || body.attempt_count !== run.attempt_count)
    return NextResponse.json({ error: "Refresh the Study to act on the current training attempt" }, { status: 409 })
  if (!["failed", "expired", "cancelled"].includes(run.status))
    return NextResponse.json({ error: "Only failed, expired, or cancelled runs can be retried" }, { status: 409 })
  if (!Number.isInteger(run.max_attempts) || run.attempt_count >= run.max_attempts)
    return NextResponse.json({ error: "Retry limit reached for this run" }, { status: 429 })
  const updated = await changeAttempt(access.access.supabase, run, true)
  if (!updated) return NextResponse.json({ error: "Training state changed or could not be verified. Refresh the Study." }, { status: 409 })
  return NextResponse.json({ run: visibleRun(updated, access.access.user.id) }, { status: 202 })
}
