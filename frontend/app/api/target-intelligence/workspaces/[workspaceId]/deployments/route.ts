import { publishedArtifact } from "@/lib/workspace-publication"
import { NextRequest, NextResponse } from "next/server"
import { getFlaskHeaders, getFlaskUrl } from "@/lib/flask-proxy"
import { getWorkspaceAccess, isWorkspaceV2Enabled, recordWorkspaceAudit } from "@/lib/target-intelligence/workspace-server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f-]{36}$/i

export async function POST(request: NextRequest, { params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await params
  if (!UUID.test(workspaceId)) return NextResponse.json({ error: "Invalid workspace ID" }, { status: 400 })
  const access = await getWorkspaceAccess(workspaceId, ["owner", "admin"])
  if (!access.access) return NextResponse.json({ error: access.error || "Deployment access denied", code: access.code }, { status: access.status || 500 })
  if (!await isWorkspaceV2Enabled(access.access.supabase)) return NextResponse.json({ error: "Study Workspace V2 is not enabled" }, { status: 404 })
  const supabase = access.access.supabase
  const user = access.access.user
  const body = await request.json().catch(() => null) as { artifact_id?: string; confirm_deployment?: boolean; name?: string; display_name?: string; description?: string; scientific_notes?: string; public_slug?: string; visibility?: string; allow_public_predictions?: boolean; allow_public_download?: boolean; public_prediction_modes?: unknown; public_requests_per_minute?: number; public_batch_limit?: number } | null
  if (body?.confirm_deployment !== true || typeof body.artifact_id !== "string" || !UUID.test(body.artifact_id)) return NextResponse.json({ error: "Explicit deployment confirmation and artifact_id are required" }, { status: 409 })

  const artifact = await publishedArtifact(supabase, workspaceId, body.artifact_id)
  if (!artifact || artifact.user_id !== user.id || artifact.status !== "approved")
    return NextResponse.json({ error: "Only an approved model artifact can be deployed" }, { status: 409 })

  const flaskResponse = await fetch(getFlaskUrl("/api/target-intelligence/deploy"), {
    method: "POST",
    headers: await getFlaskHeaders(request, "application/json"),
    body: JSON.stringify({ artifact_id: artifact.id, workspace_id: workspaceId, confirm_deployment: true }),
    cache: "no-store",
    signal: request.signal,
  })
  const validation = await flaskResponse.json().catch(() => ({}))
  if (!flaskResponse.ok) return NextResponse.json(validation, { status: flaskResponse.status })

  const latest = await supabase.from("ti_model_deployments").select("deployment_version").eq("artifact_id", artifact.id).order("deployment_version", { ascending: false }).limit(1).maybeSingle()
  const deploymentVersion = Number(latest.data?.deployment_version || 0) + 1
  const requestedName = typeof body.name === "string" ? body.name.trim().replace(/[\r\n]+/g, " ").slice(0, 120) : ""
  const name = requestedName || `${artifact.model_family} ${artifact.task_type} model`
  const slugCandidate = typeof body.public_slug === "string" ? body.public_slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) : ""
  const publicSlug = slugCandidate.length >= 3 ? slugCandidate : `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60)}-${artifact.id.slice(0, 8)}`
  const visibility = body.visibility === "public" ? "public" : "unlisted"
  const modes = Array.isArray(body.public_prediction_modes) ? body.public_prediction_modes.filter((value): value is string => value === "single" || value === "bulk") : ["single", "bulk"]
  // Worker validation may be slow. Recheck approval and publication before registration.
  const live = await publishedArtifact(supabase, workspaceId, artifact.id)
  if (!live || live.status !== "approved" || live.user_id !== user.id
      || live.root_run_id !== artifact.root_run_id || live.attempt_count !== artifact.attempt_count
      || live.training_run_id !== artifact.training_run_id || live.workspace_target_id !== artifact.workspace_target_id
      || validation.artifact_id !== artifact.id || validation.workspace_id !== workspaceId
      || validation.model_family !== live.model_family || validation.task_type !== live.task_type
      || validation.architecture !== live.architecture)
    return NextResponse.json({ error: "The approved candidate could not be verified" }, { status: 409 })
  const inserted = await supabase.from("ti_model_deployments").insert({
    workspace_id: workspaceId,
    artifact_id: artifact.id,
    user_id: user.id,
    deployment_version: deploymentVersion,
    name,
    status: "ready",
    task_type: validation.task_type,
    architecture: validation.architecture,
    model_family: validation.model_family,
    target_vocabulary: validation.target_vocabulary || [],
    model_card: { ...(validation.model_card || {}), detected_profile: validation.worker_validation || {} },
    artifact_sha256: validation.artifact_sha256,
    artifact_size_bytes: validation.artifact_size_bytes,
    deployment_config: { source: "target_modeling_workspace", estimated_cost: validation.estimated_cost || 0, estimated_runtime_seconds: validation.estimated_runtime_seconds || 1 },
    public_slug: publicSlug,
    visibility,
    display_name: typeof body.display_name === "string" ? body.display_name.trim().slice(0, 160) || name : name,
    description: typeof body.description === "string" ? body.description.trim().slice(0, 2000) : null,
    scientific_notes: typeof body.scientific_notes === "string" ? body.scientific_notes.trim().slice(0, 4000) : null,
    allow_public_predictions: body.allow_public_predictions !== false,
    allow_public_download: body.allow_public_download === true,
    public_prediction_modes: modes.length ? modes : ["single"],
    public_requests_per_minute: Math.min(120, Math.max(1, Number(body.public_requests_per_minute || 10))),
    public_batch_limit: Math.min(500, Math.max(1, Number(body.public_batch_limit || 100))),
  }).select("id, workspace_id, artifact_id, deployment_version, name, status, task_type, architecture, model_family, target_vocabulary, model_card, artifact_sha256, artifact_size_bytes, deployment_config, created_at, deployed_at").single()
  if (inserted.error || !inserted.data) return NextResponse.json({ error: "Artifact validated but deployment registration could not be saved" }, { status: 500 })

  // Mark the source candidate as deployed only after the ready registration is
  // durable. If this secondary update fails, the deployment remains usable and
  // can be reconciled from the registry without exposing the artifact path.
  await supabase.from("ti_model_artifacts").update({ status: "deployed" }).eq("id", artifact.id).eq("user_id", user.id).eq("status", "approved")
  await recordWorkspaceAudit(supabase, workspaceId, user.id, "deployment_created", { deployment_id: inserted.data.id, artifact_id: artifact.id, visibility })
  return NextResponse.json({ deployment: inserted.data, public_url: `/p/${inserted.data.id}`, requires_prediction_review: true }, { status: 201 })
}
