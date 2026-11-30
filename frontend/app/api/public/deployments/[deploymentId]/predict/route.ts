import { createHash } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { getFlaskUrl } from "@/lib/flask-proxy"
import { getServiceClient } from "@/lib/target-intelligence/workspace-server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f-]{36}$/i
const MAX_SMILES_LENGTH = 10000
const buckets = new Map<string, { count: number; resetAt: number }>()

function callerHash(request: Request) { const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown"; return createHash("sha256").update(forwarded).digest("hex").slice(0, 24) }
function callerKey(request: Request, deploymentId: string) { return deploymentId + ":" + callerHash(request) }
function allowed(key: string, limit: number) { const now = Date.now(); const current = buckets.get(key); if (!current || current.resetAt <= now) { buckets.set(key, { count: 1, resetAt: now + 60000 }); return true } if (current.count >= limit) return false; current.count += 1; return true }

export async function POST(request: NextRequest, { params }: { params: Promise<{ deploymentId: string }> }) {
  const { deploymentId } = await params
  if (!UUID.test(deploymentId)) return NextResponse.json({ error: "Invalid deployment ID" }, { status: 400 })
  const supabase = getServiceClient()
  if (!supabase) return NextResponse.json({ error: "Public deployment service is not configured" }, { status: 503 })
  const deployment = await supabase.from("ti_model_deployments").select("id,workspace_id,user_id,status,visibility,allow_public_predictions,public_requests_per_minute,public_batch_limit").eq("id", deploymentId).in("visibility", ["public", "unlisted"]).eq("status", "ready").eq("allow_public_predictions", true).maybeSingle()
  if (deployment.error) return NextResponse.json({ error: "Unable to verify public deployment" }, { status: 503 })
  if (!deployment.data) return NextResponse.json({ error: "Public deployment not found or disabled" }, { status: 404 })
  const deploymentLimit = Math.min(120, Math.max(1, Number(deployment.data.public_requests_per_minute || 10)))
  const globalLimit = Math.min(10000, Math.max(deploymentLimit, Number(process.env.QSARIFY_PUBLIC_GLOBAL_REQUESTS_PER_MINUTE || 300)))
  const quota = await supabase.rpc("consume_ti_public_prediction_quota", { p_deployment_id: deploymentId, p_caller_hash: callerHash(request), p_deployment_limit: deploymentLimit, p_global_limit: globalLimit })
  if (!quota.error && quota.data === false) return NextResponse.json({ error: "Public prediction rate limit reached. Try again shortly.", code: "public_prediction_rate_limited" }, { status: 429 })
  if (quota.error && !allowed(callerKey(request, deploymentId), deploymentLimit)) return NextResponse.json({ error: "Public prediction rate limit reached. Try again shortly.", code: "public_prediction_rate_limited" }, { status: 429 })
  const body = await request.json().catch(() => null) as { smiles?: unknown; target_identity?: unknown } | null
  const batchLimit = Math.min(500, Math.max(1, Number(deployment.data.public_batch_limit || 100)))
  if (!body || !Array.isArray(body.smiles) || body.smiles.length < 1 || body.smiles.length > batchLimit || body.smiles.some((value) => typeof value !== "string" || value.length > MAX_SMILES_LENGTH)) return NextResponse.json({ error: `smiles must contain 1-${batchLimit} strings within the supported length` }, { status: 400 })
  if (body.target_identity !== undefined && typeof body.target_identity !== "string") return NextResponse.json({ error: "target_identity must be a string" }, { status: 400 })
  const token = process.env.QSARIFY_PUBLIC_INTERNAL_TOKEN
  if (!token) return NextResponse.json({ error: "Public prediction service is not configured" }, { status: 503 })
  const upstream = await fetch(getFlaskUrl("/api/target-intelligence/deployment-predict"), { method: "POST", headers: { "Content-Type": "application/json", "X-QSARIFY-Public-Token": token }, body: JSON.stringify({ deployment_id: deploymentId, workspace_id: deployment.data.workspace_id, public_owner_id: deployment.data.user_id, smiles: body.smiles, target_identity: body.target_identity }), cache: "no-store", signal: request.signal })
  const payload = await upstream.json().catch(() => ({ error: "Prediction service returned an invalid response" }))
  if (upstream.ok) await supabase.from("ti_usage_events").insert({ anonymous_run_hash: createHash("sha256").update(callerKey(request, deploymentId)).digest("hex"), event_type: "public_prediction", input_tokens: body.smiles.length, estimated_cost: 0 })
  return NextResponse.json(payload, { status: upstream.status })
}
