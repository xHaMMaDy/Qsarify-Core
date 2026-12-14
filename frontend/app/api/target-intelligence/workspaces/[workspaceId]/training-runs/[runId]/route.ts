import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { RUN_SELECT, verifiedTrainingRuns } from "@/lib/workspace-publication"

export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f-]{36}$/i

export async function GET(_request: Request, { params }: { params: Promise<{ workspaceId: string; runId: string }> }) {
  const { workspaceId, runId } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Authentication is required" }, { status: 401 })
  if (!UUID.test(workspaceId) || !UUID.test(runId)) return NextResponse.json({ error: "Invalid workspace or run ID" }, { status: 400 })
  const { data, error } = await supabase.from("ti_training_runs").select(RUN_SELECT)
    .eq("id", runId).eq("workspace_id", workspaceId).eq("user_id", user.id).maybeSingle()
  if (error) return NextResponse.json({ error: "Unable to load training run" }, { status: 500 })
  if (!data) return NextResponse.json({ error: "Training run not found" }, { status: 404 })
  const [verified] = await verifiedTrainingRuns(supabase, workspaceId, user.id, [data])
  // Keep the collection's scope and verification flags out of the owner response.
  const {
    own_run: _own, parent_run_id: _parent, execution_scope: _scope, publication_unverified: _unverified, ...run
  }: typeof verified & { publication_unverified?: boolean } = verified
  return NextResponse.json({ run })
}
