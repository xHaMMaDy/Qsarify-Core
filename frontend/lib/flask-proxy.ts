import { createClient } from "@/lib/supabase/server"
import { isIP } from "node:net"
import { NextResponse, type NextRequest } from "next/server"

/**
 * Get the Flask backend base URL from environment.
 */
export function getFlaskUrl(path: string): string {
  const base = process.env.FLASK_BASE || "http://127.0.0.1:5000"
  return `${base}${path}`
}

/**
 * Build headers for proxying requests to Flask, including:
 * - Forwarded cookies (for Flask session continuity)
 * - Supabase JWT auth token (for backend authentication)
 * - Optional Content-Type
 */
export async function getFlaskHeaders(
  request: NextRequest,
  contentType?: string
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {}

  if (contentType) {
    headers["Content-Type"] = contentType
  }

  // The ingress adds its observed client address at the right of the chain.
  // Build this private upstream header here instead of accepting it from clients.
  const clientIp = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim()
  if (clientIp && isIP(clientIp)) {
    headers["X-QSARify-Client-IP"] = clientIp
  }

  // Forward cookies for Flask session continuity
  const cookieHeader = request.headers.get("cookie")
  if (cookieHeader) {
    headers["Cookie"] = cookieHeader
  }

  // Forward Supabase auth token for backend JWT verification
  try {
    const supabase = await createClient()
    const { data: { session } } = await supabase.auth.getSession()
    if (session?.access_token) {
      headers["Authorization"] = `Bearer ${session.access_token}`
    }
  } catch {
    // If Supabase is not configured or session retrieval fails,
    // proceed without auth header — backend will reject if required
  }

  return headers
}

/**
 * Forward Set-Cookie headers from a Flask response to a Next.js response.
 */
export function forwardSetCookie(
  flaskResponse: Response,
  nextResponse: Response
): void {
  const setCookie = flaskResponse.headers.get("set-cookie")
  if (setCookie) {
    nextResponse.headers.set("Set-Cookie", setCookie)
  }
}

/** Keep Flask's status, session cookie and quota reset visible to the client. */
export function flaskJsonResponse(upstream: Response): Response {
  let response: Response
  if (upstream.headers.get("content-type")?.includes("application/json")) {
    response = new Response(upstream.body, {
      status: upstream.status,
      headers: { "Content-Type": "application/json" },
    })
  } else {
    void upstream.body?.cancel()
    const status = upstream.ok ? 502 : upstream.status
    const error = status === 413 ? "The request exceeds the allowed size." : "The service could not complete the request."
    response = NextResponse.json({ error }, { status })
  }
  forwardSetCookie(upstream, response)
  const retryAfter = upstream.headers.get("retry-after")
  if (upstream.status === 429 && retryAfter) response.headers.set("Retry-After", retryAfter)
  response.headers.set("Cache-Control", "no-store")
  return response
}
