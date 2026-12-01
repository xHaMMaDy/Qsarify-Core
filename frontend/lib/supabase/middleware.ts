import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { addSecurityHeaders, checkRateLimit, logSecurityEvent } from "@/lib/utils/security"

// Check if Supabase environment variables are available
export const isSupabaseConfigured =
  typeof process.env.NEXT_PUBLIC_SUPABASE_URL === "string" &&
  process.env.NEXT_PUBLIC_SUPABASE_URL.length > 0 &&
  typeof process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY === "string" &&
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY.length > 0

const FLASK_COMPUTE_ROUTES = new Set([
  "/api/predict",
  "/api/chembl-data-stream",
  "/api/training/models-and-params",
  "/api/training/process-data",
  "/api/training/reset",
  "/api/training/train",
  "/api/training/tune-hyperparameters",
  "/api/training/update-session-data",
  "/api/training/upload",
])

function usesFlaskComputeLimits(path: string) {
  return FLASK_COMPUTE_ROUTES.has(path) ||
    /^\/api\/(training\/task-status|download-(model|tuned-model|report|tuning-report))\/[^/]+$/.test(path)
}

export async function updateSession(request: NextRequest) {
  // If Supabase is not configured, just continue without auth
  if (!isSupabaseConfigured) {
    return NextResponse.next({
      request,
    })
  }

  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options))
        },
      },
    },
  )

  const requestUrl = new URL(request.url)

  // Refresh session by validating current user - required for Server Components
  const { data: { user } } = await supabase.auth.getUser()

  // Log only authentication state; never emit user identifiers or tokens.
  console.log('[Middleware] Session check:', user ? 'authenticated' : 'anonymous')

  // Add security headers to all responses
  const secureResponse = addSecurityHeaders(supabaseResponse)

  // Rate limiting for API endpoints
  if (requestUrl.pathname.startsWith('/api/') && !usesFlaskComputeLimits(requestUrl.pathname)) {
    const endpoint = requestUrl.pathname.replace('/api/', '').split('/')[0]

    if (!checkRateLimit(request, endpoint)) {
      logSecurityEvent('Rate limit exceeded', {
        endpoint: requestUrl.pathname,
        method: request.method
      }, request)

      return NextResponse.json(
        { error: 'Too many requests. Please try again later.' },
        { status: 429 }
      )
    }
  }

  return secureResponse
}
