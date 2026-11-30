import { NextResponse } from "next/server"
import { getAuthenticatedContext } from "@/lib/target-intelligence/workspace-server"

export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f-]{36}$/i

export async function PATCH(request: Request, { params }: { params: Promise<{ modelId: string }> }) {
  const { modelId } = await params
  if (!UUID.test(modelId)) return NextResponse.json({ error: "Invalid model ID" }, { status: 400 })
  const { supabase, user } = await getAuthenticatedContext()
  if (!user) return NextResponse.json({ error: "Authentication is required" }, { status: 401 })
  const body = await request.json().catch(() => null) as { metadata_confirmed?: unknown; feature_schema?: unknown; target_semantics?: unknown } | null
  if (body?.metadata_confirmed !== true || !body.feature_schema || typeof body.target_semantics !== "string" || !body.target_semantics.trim()) return NextResponse.json({ error: "Explicit feature schema and target semantics confirmation are required" }, { status: 400 })
  const updated = await supabase.from("ti_uploaded_models").update({ metadata_confirmed: true, feature_schema: body.feature_schema, target_semantics: body.target_semantics.trim().slice(0, 500) }).eq("id", modelId).eq("user_id", user.id).select("id,display_name,capability_profile,feature_schema,target_semantics,metadata_confirmed,status,updated_at").single()
  if (updated.error || !updated.data) return NextResponse.json({ error: "Uploaded model not found" }, { status: 404 })
  return NextResponse.json({ model: updated.data })
}
