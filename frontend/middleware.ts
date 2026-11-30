import { updateSession } from "@/lib/supabase/middleware"
import { NextResponse, type NextRequest } from "next/server"

const PUBLIC_REVIEWER_DEMO_ASSETS = new Set([
  "/reviewer-demo.html",
  "/reviewer-demo.css",
  "/reviewer-demo.js",
])

export async function middleware(request: NextRequest) {
  // The standalone fixture demo and its local assets do not use auth, Supabase,
  // or any application API. Keep these requests out of session refresh.
  if (PUBLIC_REVIEWER_DEMO_ASSETS.has(request.nextUrl.pathname)) {
    return NextResponse.next({ request })
  }

  return await updateSession(request)
}

export const config = {
  matcher: [
    // Match all request paths except for the ones starting with:
    // - _next/static (static files)
    // - _next/image (image optimization files)
    // - favicon.ico (favicon file)
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
}
