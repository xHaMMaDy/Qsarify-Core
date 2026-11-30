import { createClient } from "@/lib/supabase/server"
import { type NextRequest } from "next/server"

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
