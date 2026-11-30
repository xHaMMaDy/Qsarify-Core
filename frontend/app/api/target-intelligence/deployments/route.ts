import { NextResponse } from "next/server"
import { getAuthenticatedContext, getWorkspaceAccess } from "@/lib/target-intelligence/workspace-server"

export const dynamic = "force-dynamic"
const SELECT = "id, workspace_id, artifact_id, deployment_version, name, display_name, description, status, visibility, allow_public_predictions, allow_public_download, public_slug, task_type, architecture, model_family, target_vocabulary, model_card, artifact_sha256, artifact_size_bytes, deployment_config, created_at, deployed_at"

export async function GET(request: Request) {
  const workspaceId = new URL(request.url).searchParams.get("workspace_id")
  if (workspaceId) {
    const access = await getWorkspaceAccess(workspaceId, ["owner", "admin"])
    if (!access.access) return NextResponse.json({ error: access.error || "Deployment access denied", code: access.code }, { status: access.status || 403 })
    const result = await access.access.supabase.from("ti_model_deployments").select(SELECT).eq("workspace_id", workspaceId).order("created_at", { ascending: false })
    if (result.error) return NextResponse.json({ error: "Unable to load Study deployments" }, { status: 500 })
    return NextResponse.json({ deployments: result.data || [] })
  }
  const { supabase, user } = await getAuthenticatedContext()
  if (!user) return NextResponse.json({ error: "Authentication is required" }, { status: 401 })
  const result = await supabase.from("ti_model_deployments").select(SELECT).eq("user_id", user.id).order("created_at", { ascending: false })
  if (result.error) return NextResponse.json({ error: "Unable to load deployed workspace models" }, { status: 500 })
  return NextResponse.json({ deployments: result.data || [] })
}
