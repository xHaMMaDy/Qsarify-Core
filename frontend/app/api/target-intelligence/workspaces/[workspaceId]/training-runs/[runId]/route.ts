import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f-]{36}$/i

export async function GET(_request: Request, { params }: { params: Promise<{ workspaceId: string; runId: string }> }) {
  const { workspaceId, runId } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Authentication is required" }, { status: 401 })
  if (!UUID.test(workspaceId) || !UUID.test(runId)) return NextResponse.json({ error: "Invalid workspace or run ID" }, { status: 400 })
  const { data, error } = await supabase.from("ti_training_runs").select("id, workspace_id, dataset_ids, task_type, architecture, model_names, status, progress_stage, progress_percent, attempt_count, max_attempts, cancel_requested, result_summary, artifact_ids, warnings, expected_cost, expected_runtime_seconds, last_error, queued_at, started_at, completed_at, expires_at, created_at, updated_at").eq("id", runId).eq("workspace_id", workspaceId).eq("user_id", user.id).maybeSingle()
  if (error) return NextResponse.json({ error: "Unable to load training run" }, { status: 500 })
  if (!data) return NextResponse.json({ error: "Training run not found" }, { status: 404 })
  return NextResponse.json({ run: data })
}
