import type { NextRequest } from "next/server"
import { getFlaskHeaders, getFlaskUrl } from "@/lib/flask-proxy"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(request: NextRequest) {
  let body: string
  try {
    body = await request.text()
    if (!body || body.length > 150_000) return Response.json({ error: "Chat request is missing or too large" }, { status: 413 })
    JSON.parse(body)
  } catch {
    return Response.json({ error: "Request body must be valid JSON" }, { status: 400 })
  }
  try {
    const response = await fetch(getFlaskUrl("/api/target-intelligence/chat"), {
      method: "POST",
      headers: await getFlaskHeaders(request, "application/json"),
      body,
      cache: "no-store",
      signal: request.signal,
    })
    const text = await response.text()
    const contentType = response.headers.get("content-type") || ""
    if (!contentType.includes("application/json") || text.trimStart().startsWith("<")) {
      return Response.json({ error: "Report chat backend returned an unexpected response" }, { status: response.status })
    }
    return new Response(text, { status: response.status, headers: { "Content-Type": contentType } })
  } catch {
    return Response.json({ error: "Report chat backend is unavailable" }, { status: 502 })
  }
}
