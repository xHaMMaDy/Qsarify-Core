import { createClient } from "@/lib/supabase/server"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"

export async function POST() {
  try {
    const supabase = await createClient()
    await supabase.auth.signOut()

    // Also manually clear all Supabase auth cookies
    const cookieStore = await cookies()
    const allCookies = cookieStore.getAll()
    const response = NextResponse.json({ success: true })

    for (const cookie of allCookies) {
      if (cookie.name.startsWith('sb-') || cookie.name.includes('supabase')) {
        response.cookies.set(cookie.name, '', {
          expires: new Date(0),
          path: '/',
        })
      }
    }

    return response
  } catch (error) {
    console.error('[API] Sign out error:', error)
    // Even on error, try to clear cookies
    const response = NextResponse.json({ success: true })
    const cookieStore = await cookies()
    for (const cookie of cookieStore.getAll()) {
      if (cookie.name.startsWith('sb-') || cookie.name.includes('supabase')) {
        response.cookies.set(cookie.name, '', {
          expires: new Date(0),
          path: '/',
        })
      }
    }
    return response
  }
}
