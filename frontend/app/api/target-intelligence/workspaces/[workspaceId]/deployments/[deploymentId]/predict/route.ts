import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { getFlaskHeaders, getFlaskUrl } from "@/lib/flask-proxy"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f-]{36}$/i
const MAX_BATCH = 500
const MAX_SMILES_LENGTH = 10000

export async function POST(request: NextRequest, { params }: { params: Promise<{ workspaceId: string; deploymentId: string }> }) {
  const { workspaceId, deploymentId } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Authentication is required for prediction" }, { status: 401 })
  if (!UUID.test(workspaceId) || !UUID.test(deploymentId)) return NextResponse.json({ error: "Invalid workspace or deployment ID" }, { status: 400 })
  const body = await request.json().catch(() => null) as { smiles?: unknown; target_identity?: unknown } | null
  if (!body || !Array.isArray(body.smiles) || body.smiles.length < 1 || body.smiles.length > MAX_BATCH || body.smiles.some((value) => typeof value !== "string" || value.length > MAX_SMILES_LENGTH)) {
    return NextResponse.json({ error: `smiles must contain 1-${MAX_BATCH} strings within the supported length` }, { status: 400 })
  }
  if (body.target_identity !== undefined && typeof body.target_identity !== "string") return NextResponse.json({ error: "target_identity must be a string" }, { status: 400 })
  const deployment = await supabase.from("ti_model_deployments").select("id, workspace_id, status").eq("id", deploymentId).eq("workspace_id", workspaceId).eq("user_id", user.id).eq("status", "ready").maybeSingle()
  if (deployment.error) return NextResponse.json({ error: "Unable to verify deployment" }, { status: 500 })
  if (!deployment.data) return NextResponse.json({ error: "Deployment not found or is not ready" }, { status: 404 })
  const upstream = await fetch(getFlaskUrl("/api/target-intelligence/deployment-predict"), {
    method: "POST",
    headers: await getFlaskHeaders(request, "application/json"),
    body: JSON.stringify({ deployment_id: deploymentId, workspace_id: workspaceId, smiles: body.smiles, target_identity: body.target_identity }),
    cache: "no-store",
    signal: request.signal,
  })
  const payload = await upstream.json().catch(() => ({ error: "Prediction service returned an invalid response" }))
  return NextResponse.json(payload, { status: upstream.status })
}
