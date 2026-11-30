import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { getWorkspaceAccess } from "@/lib/target-intelligence/workspace-server"

export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f-]{36}$/i
const SLUG = /^[a-z0-9][a-z0-9-]{2,79}$/

async function deploymentContext(deploymentId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { response: NextResponse.json({ error: "Authentication is required" }, { status: 401 }) }
  if (!UUID.test(deploymentId)) return { response: NextResponse.json({ error: "Invalid deployment ID" }, { status: 400 }) }
  const current = await supabase.from("ti_model_deployments").select("id,workspace_id,user_id,status").eq("id", deploymentId).maybeSingle()
  if (current.error) return { response: NextResponse.json({ error: "Unable to load deployment" }, { status: 503 }) }
  if (!current.data) return { response: NextResponse.json({ error: "Deployment not found" }, { status: 404 }) }
  const access = await getWorkspaceAccess(current.data.workspace_id, ["owner", "admin"])
  if (!access.access) return { response: NextResponse.json({ error: access.error || "Deployment access denied", code: access.code }, { status: access.status || 403 }) }
  return { supabase, user, current: current.data, access: access.access }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ deploymentId: string }> }) {
  const { deploymentId } = await params
  const context = await deploymentContext(deploymentId)
  if ("response" in context) return context.response
  const body = await request.json().catch(() => null) as { action?: string; target_deployment_id?: string; display_name?: string; description?: string; scientific_notes?: string; public_slug?: string; visibility?: string; allow_public_predictions?: boolean; allow_public_download?: boolean; public_prediction_modes?: unknown; public_requests_per_minute?: number; public_batch_limit?: number } | null
  if (!body?.action || !["deactivate", "rollback", "update"].includes(body.action)) return NextResponse.json({ error: "action must be update, deactivate, or rollback" }, { status: 400 })

  if (body.action === "deactivate") {
    if (context.current.status !== "ready") return NextResponse.json({ error: "Only an active deployment can be disabled" }, { status: 409 })
    const updated = await context.supabase.from("ti_model_deployments").update({ status: "deactivated", deactivated_at: new Date().toISOString(), allow_public_predictions: false }).eq("id", deploymentId).eq("workspace_id", context.current.workspace_id).eq("status", "ready").select("id, status, deactivated_at, updated_at").single()
    if (updated.error || !updated.data) return NextResponse.json({ error: "Unable to disable deployment" }, { status: 500 })
    return NextResponse.json({ deployment: updated.data })
  }

  if (body.action === "rollback") {
    if (!UUID.test(body.target_deployment_id || "")) return NextResponse.json({ error: "rollback requires target_deployment_id" }, { status: 400 })
    if (context.current.status !== "ready") return NextResponse.json({ error: "The current deployment must be active before rollback" }, { status: 409 })
    const rollback = await context.supabase.rpc("rollback_ti_model_deployment", { p_current_deployment_id: deploymentId, p_target_deployment_id: body.target_deployment_id })
    if (rollback.error) return NextResponse.json({ error: "Rollback target is not owned, disabled, or compatible" }, { status: 409 })
    return NextResponse.json({ deployment: { id: body.target_deployment_id, status: "ready" }, rolled_back_from: deploymentId, rollback: rollback.data })
  }

  const displayName = typeof body.display_name === "string" ? body.display_name.trim().replace(/[\r\n]+/g, " ").slice(0, 160) : ""
  const description = typeof body.description === "string" ? body.description.trim().slice(0, 2000) : null
  const scientificNotes = typeof body.scientific_notes === "string" ? body.scientific_notes.trim().slice(0, 4000) : null
  const slug = typeof body.public_slug === "string" ? body.public_slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) : ""
  if (slug && !SLUG.test(slug)) return NextResponse.json({ error: "public_slug must contain 3-80 lowercase letters, numbers, or hyphens" }, { status: 400 })
  const modes = Array.isArray(body.public_prediction_modes) ? body.public_prediction_modes.filter((value): value is string => value === "single" || value === "bulk") : undefined
  const update = await context.supabase.from("ti_model_deployments").update({
    display_name: displayName || undefined,
    description,
    scientific_notes: scientificNotes,
    public_slug: slug || null,
    visibility: body.visibility === "public" ? "public" : "unlisted",
    allow_public_predictions: body.allow_public_predictions !== false && context.current.status === "ready",
    allow_public_download: body.allow_public_download === true,
    public_prediction_modes: modes?.length ? modes : undefined,
    public_requests_per_minute: Math.min(120, Math.max(1, Number(body.public_requests_per_minute || 10))),
    public_batch_limit: Math.min(500, Math.max(1, Number(body.public_batch_limit || 100))),
  }).eq("id", deploymentId).eq("workspace_id", context.current.workspace_id).select("id,workspace_id,name,display_name,description,scientific_notes,public_slug,visibility,status,allow_public_predictions,allow_public_download,public_requests_per_minute,public_batch_limit,updated_at").single()
  if (update.error || !update.data) return NextResponse.json({ error: "Unable to update deployment metadata" }, { status: 409 })
  return NextResponse.json({ deployment: update.data })
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ deploymentId: string }> }) {
  const { deploymentId } = await params
  const context = await deploymentContext(deploymentId)
  if ("response" in context) return context.response
  if (context.current.status === "ready") return NextResponse.json({ error: "Disable the deployment before permanently deleting it" }, { status: 409 })
  const deleted = await context.supabase.from("ti_model_deployments").delete().eq("id", deploymentId).eq("workspace_id", context.current.workspace_id).neq("status", "ready").select("id").maybeSingle()
  if (deleted.error) return NextResponse.json({ error: "Unable to delete deployment" }, { status: 500 })
  if (!deleted.data) return NextResponse.json({ error: "Deployment was not deletable" }, { status: 409 })
  return NextResponse.json({ deleted: deleted.data.id })
}
