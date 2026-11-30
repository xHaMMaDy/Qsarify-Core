import type { NextRequest } from "next/server"
import { getFlaskHeaders, getFlaskUrl } from "@/lib/flask-proxy"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(request: NextRequest) {
  let body: string
  try {
    body = await request.text()
    if (!body || body.length > 100_000) {
      return Response.json({ error: "Request body is missing or too large" }, { status: 413 })
    }
    JSON.parse(body)
  } catch {
    return Response.json({ error: "Request body must be valid JSON" }, { status: 400 })
  }

  let response: Response
  try {
    const headers = await getFlaskHeaders(request, "application/json")
    response = await fetch(getFlaskUrl("/api/target-intelligence/search"), {
      method: "POST",
      headers,
      body,
      cache: "no-store",
      signal: request.signal,
    })
  } catch {
    return Response.json({ error: "Target Intelligence backend is unavailable" }, { status: 502 })
  }

  const responseBody = await response.text()
  const contentType = response.headers.get("content-type") || ""
  if (!contentType.includes("application/json") || responseBody.trimStart().startsWith("<")) {
    const message = response.status === 429
      ? "Daily public search quota reached. Sign in for the authenticated quota or try again later."
      : `Target Intelligence backend returned an unexpected HTTP ${response.status} response.`
    return Response.json({ error: message, code: response.status === 429 ? "quota_exceeded" : "backend_error" }, { status: response.status })
  }
  return new Response(responseBody, {
    status: response.status,
    headers: { "Content-Type": contentType },
  })
}
