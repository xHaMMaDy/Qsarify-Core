import { NextResponse, type NextRequest } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { sanitizeInput, isValidName } from "@/lib/utils/validation"

// POST: Validate/sanitize onboarding data and update the profiles table.
// NOTE: user_metadata (auth.updateUser) is handled CLIENT-SIDE to avoid
// large Set-Cookie headers passing through nginx (causes 502).
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await request.json()
    const { title, first_name, last_name, institution, role } = body

    if (!title || !first_name || !last_name || !institution || !role) {
      return NextResponse.json({ error: "All fields are required" }, { status: 400 })
    }

    const sanitizedTitle = sanitizeInput(title.toString()).slice(0, 50)
    const sanitizedFirstName = sanitizeInput(first_name.toString())
    const sanitizedLastName = sanitizeInput(last_name.toString())
    const sanitizedInstitution = sanitizeInput(institution.toString()).slice(0, 200)
    const sanitizedRole = sanitizeInput(role.toString()).slice(0, 100)

    if (!isValidName(sanitizedFirstName)) {
      return NextResponse.json(
        { error: "First name must contain only letters, spaces, hyphens, and apostrophes" },
        { status: 400 }
      )
    }
    if (!isValidName(sanitizedLastName)) {
      return NextResponse.json(
        { error: "Last name must contain only letters, spaces, hyphens, and apostrophes" },
        { status: 400 }
      )
    }

    const fullName = `${sanitizedFirstName} ${sanitizedLastName}`.trim()

    // Update profiles table (only columns that exist)
    const { error: profileError } = await supabase
      .from("profiles")
      .update({
        title: sanitizedTitle,
        first_name: sanitizedFirstName,
        last_name: sanitizedLastName,
        full_name: fullName,
      })
      .eq("user_id", user.id)

    if (profileError) {
      console.warn("[Onboarding] Profile table update failed:", profileError.message)
    }

    // Return sanitized data + set a cookie so middleware can detect
    // onboarding completion even if client-side updateUser() is slow
    const response = NextResponse.json({
      success: true,
      data: {
        title: sanitizedTitle,
        first_name: sanitizedFirstName,
        last_name: sanitizedLastName,
        full_name: fullName,
        institution: sanitizedInstitution,
        role: sanitizedRole,
      },
    })
    response.cookies.set("onboarding_completed", "true", {
      path: "/",
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 365,
    })
    return response
  } catch (error) {
    console.error("[Onboarding] Unexpected error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
