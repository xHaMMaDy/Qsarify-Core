import { NextRequest, NextResponse } from "next/server"
import { getFlaskHeaders, getFlaskUrl } from "@/lib/flask-proxy"
import { getAuthenticatedContext } from "@/lib/target-intelligence/workspace-server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f-]{36}$/i

export async function POST(request: NextRequest, { params }: { params: Promise<{ modelId: string }> }) {
  const { modelId } = await params
  if (!UUID.test(modelId)) return NextResponse.json({ error: "Invalid model ID" }, { status: 400 })
  const { supabase, user } = await getAuthenticatedContext()
  if (!user) return NextResponse.json({ error: "Authentication is required" }, { status: 401 })
  const body = await request.json().catch(() => null) as { features?: unknown } | null
  if (!Array.isArray(body?.features)) return NextResponse.json({ error: "features must be an array of numeric rows" }, { status: 400 })
  const model = await supabase.from("ti_uploaded_models").select("id,checksum_sha256,metadata_confirmed,status").eq("id", modelId).eq("user_id", user.id).maybeSingle()
  if (model.error) return NextResponse.json({ error: "Unable to load uploaded model" }, { status: 500 })
  if (!model.data) return NextResponse.json({ error: "Uploaded model not found" }, { status: 404 })
  if (!model.data.metadata_confirmed) return NextResponse.json({ error: "Confirm the detected model profile before prediction", code: "metadata_confirmation_required" }, { status: 409 })
  const upstream = await fetch(getFlaskUrl("/api/target-intelligence/uploaded-model-predict"), { method: "POST", headers: await getFlaskHeaders(request, "application/json"), body: JSON.stringify({ model_id: modelId, features: body.features }), cache: "no-store", signal: request.signal })
  const payload = await upstream.json().catch(() => ({ error: "Prediction service returned invalid JSON" }))
  return NextResponse.json(payload, { status: upstream.status })
}
