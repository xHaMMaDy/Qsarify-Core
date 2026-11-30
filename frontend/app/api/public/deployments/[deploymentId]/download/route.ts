import { NextRequest, NextResponse } from "next/server"
import { getFlaskUrl } from "@/lib/flask-proxy"
import { getServiceClient } from "@/lib/target-intelligence/workspace-server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f-]{36}$/i

export async function GET(request: NextRequest, { params }: { params: Promise<{ deploymentId: string }> }) {
  const { deploymentId } = await params
  if (!UUID.test(deploymentId)) return NextResponse.json({ error: "Invalid deployment ID" }, { status: 400 })
  const supabase = getServiceClient()
  const token = process.env.QSARIFY_PUBLIC_INTERNAL_TOKEN
  if (!supabase || !token) return NextResponse.json({ error: "Public artifact service is not configured" }, { status: 503 })
  const deployment = await supabase.from("ti_model_deployments").select("id").eq("id", deploymentId).in("visibility", ["public", "unlisted"]).eq("status", "ready").eq("allow_public_download", true).maybeSingle()
  if (deployment.error) return NextResponse.json({ error: "Unable to verify public artifact" }, { status: 503 })
  if (!deployment.data) return NextResponse.json({ error: "Public artifact not found" }, { status: 404 })
  const requestedKind = new URL(request.url).searchParams.get("kind")
  const kind = requestedKind === "manifest" || requestedKind === "bundle" ? requestedKind : "model"
  const upstream = await fetch(getFlaskUrl(`/api/target-intelligence/public-artifact-download?deployment_id=${encodeURIComponent(deploymentId)}&kind=${kind}`), { headers: { "X-QSARIFY-Public-Token": token }, cache: "no-store", signal: request.signal })
  if (!upstream.ok) {
    const payload = await upstream.json().catch(() => ({ error: "Public artifact download failed" }))
    return NextResponse.json(payload, { status: upstream.status })
  }
  const headers = new Headers()
  const contentType = upstream.headers.get("content-type")
  const disposition = upstream.headers.get("content-disposition")
  if (contentType) headers.set("content-type", contentType)
  if (disposition) headers.set("content-disposition", disposition)
  return new NextResponse(upstream.body, { status: 200, headers })
}
