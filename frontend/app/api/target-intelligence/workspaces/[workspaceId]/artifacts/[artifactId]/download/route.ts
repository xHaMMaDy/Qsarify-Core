import { publishedArtifact } from "@/lib/workspace-publication"
import { NextRequest, NextResponse } from "next/server"
import { getFlaskHeaders, getFlaskUrl } from "@/lib/flask-proxy"
import { getWorkspaceAccess } from "@/lib/target-intelligence/workspace-server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const UUID = /^[0-9a-f-]{36}$/i

export async function GET(request: NextRequest, { params }: { params: Promise<{ workspaceId: string; artifactId: string }> }) {
  const { workspaceId, artifactId } = await params
  if (!UUID.test(workspaceId) || !UUID.test(artifactId)) return NextResponse.json({ error: "Invalid Study or artifact ID" }, { status: 400 })
  const access = await getWorkspaceAccess(workspaceId, ["owner", "admin"])
  if (!access.access) return NextResponse.json({ error: access.error || "Artifact download access denied" }, { status: access.status || 500 })
  const artifact = await publishedArtifact(access.access.supabase, workspaceId, artifactId)
  if (!artifact || (access.access.role !== "admin" && artifact.user_id !== access.access.user.id))
    return NextResponse.json({ error: "Published artifact not found" }, { status: 404 })
  const requestedKind = new URL(request.url).searchParams.get("kind")
  const kind = requestedKind ?? "model"
  if (!["model", "manifest", "bundle"].includes(kind))
    return NextResponse.json({ error: "Unsupported download kind" }, { status: 400 })
  const flaskHeaders = await getFlaskHeaders(request)
  if (access.access.role === "admin" && process.env.QSARIFY_PUBLIC_INTERNAL_TOKEN) flaskHeaders["X-QSARIFY-Admin-Authorized"] = process.env.QSARIFY_PUBLIC_INTERNAL_TOKEN
  const query = new URLSearchParams({ artifact_id: artifactId, workspace_id: workspaceId, kind })
  const upstream = await fetch(getFlaskUrl(`/api/target-intelligence/artifact-download?${query}`), { headers: flaskHeaders, cache: "no-store", signal: request.signal })
  if (!upstream.ok) { const payload = await upstream.json().catch(() => ({ error: "Artifact download failed" })); return NextResponse.json(payload, { status: upstream.status }) }
  const headers = new Headers({ "Cache-Control": "private, no-store" }); const contentType = upstream.headers.get("content-type"); const disposition = upstream.headers.get("content-disposition"); if (contentType) headers.set("content-type", contentType); if (disposition) headers.set("content-disposition", disposition); return new NextResponse(upstream.body, { status: 200, headers })
}
