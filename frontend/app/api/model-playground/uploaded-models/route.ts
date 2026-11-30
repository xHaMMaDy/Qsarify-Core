import { NextRequest, NextResponse } from "next/server"
import { getAuthenticatedContext } from "@/lib/target-intelligence/workspace-server"
import { getFlaskHeaders, getFlaskUrl } from "@/lib/flask-proxy"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const MAX_UPLOAD_BYTES = 512 * 1024 * 1024

export async function GET() {
  const { supabase, user } = await getAuthenticatedContext()
  if (!user) return NextResponse.json({ error: "Authentication is required" }, { status: 401 })
  const result = await supabase.from("ti_uploaded_models").select("id,display_name,checksum_sha256,artifact_size_bytes,artifact_format,capability_profile,manifest,feature_schema,target_semantics,metadata_confirmed,status,last_error,created_at,updated_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(50)
  if (result.error) return NextResponse.json({ error: "Unable to load uploaded model registry" }, { status: 500 })
  return NextResponse.json({ models: result.data || [] })
}

export async function POST(request: NextRequest) {
  const { supabase, user } = await getAuthenticatedContext()
  if (!user) return NextResponse.json({ error: "Authentication is required for model upload" }, { status: 401 })
  const form = await request.formData()
  const file = form.get("model")
  const displayName = typeof form.get("display_name") === "string" ? String(form.get("display_name")) : "Uploaded model"
  if (!(file instanceof File)) return NextResponse.json({ error: "A .pkl or .joblib model file is required" }, { status: 400 })
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) return NextResponse.json({ error: "Model file must be between 1 byte and 512 MB" }, { status: 413 })
  const suffix = file.name.toLowerCase().split(".").pop()
  if (suffix !== "pkl" && suffix !== "joblib") return NextResponse.json({ error: "Only .pkl and .joblib model files are supported" }, { status: 415 })
  const forward = new FormData()
  forward.set("model", file, file.name)
  forward.set("display_name", displayName.slice(0, 160))
  const upstream = await fetch(getFlaskUrl("/api/target-intelligence/model-upload"), { method: "POST", headers: await getFlaskHeaders(request), body: forward, cache: "no-store", signal: request.signal })
  const payload = await upstream.json().catch(() => ({ error: "Model inspection returned an invalid response" }))
  if (!upstream.ok || !payload.model) return NextResponse.json(payload, { status: upstream.status })
  const model = payload.model
  const inserted = await supabase.from("ti_uploaded_models").insert({ id: model.id, user_id: user.id, display_name: model.display_name || displayName.slice(0, 160), storage_key: model.storage_key, checksum_sha256: model.checksum_sha256, artifact_size_bytes: model.artifact_size_bytes, artifact_format: model.artifact_format, capability_profile: model.capability_profile || {}, manifest: { model_id: model.id, format: model.artifact_format, checksum_sha256: model.checksum_sha256, artifact_size_bytes: model.artifact_size_bytes, inspected_at: new Date().toISOString() }, status: "ready" }).select("id,display_name,checksum_sha256,artifact_size_bytes,artifact_format,capability_profile,manifest,feature_schema,target_semantics,metadata_confirmed,status,last_error,created_at,updated_at").single()
  if (inserted.error || !inserted.data) return NextResponse.json({ error: "Model was inspected but registry persistence failed" }, { status: 500 })
  return NextResponse.json({ model: inserted.data }, { status: 201 })
}
