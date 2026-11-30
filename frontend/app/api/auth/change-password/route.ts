import { NextResponse, type NextRequest } from "next/server"
import { createClient } from "@/lib/supabase/server"
// Remove bcrypt import since Supabase handles password hashing internally
import { sanitizeInput } from "@/lib/utils/validation"

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await request.json()
    const { currentPassword, newPassword } = body

    // Sanitize and validate input
    const sanitizedCurrentPassword = sanitizeInput(currentPassword || '')
    const sanitizedNewPassword = sanitizeInput(newPassword || '')

    if (!sanitizedCurrentPassword || !sanitizedNewPassword) {
      return NextResponse.json(
        { error: "Current password and new password are required" },
        { status: 400 }
      )
    }

    // Validate new password strength
    if (sanitizedNewPassword.length < 8 || sanitizedNewPassword.length > 128) {
      return NextResponse.json(
        { error: "New password must be between 8 and 128 characters long" },
        { status: 400 }
      )
    }

    // Check for uppercase, lowercase, number, and special character
    const hasUppercase = /[A-Z]/.test(sanitizedNewPassword)
    const hasLowercase = /[a-z]/.test(sanitizedNewPassword)
    const hasNumber = /\d/.test(sanitizedNewPassword)
    const hasSpecialChar = /[!@#$%^&*(),.?":{}|<>]/.test(sanitizedNewPassword)

    if (!hasUppercase || !hasLowercase || !hasNumber || !hasSpecialChar) {
      return NextResponse.json(
        {
          error: "New password must contain at least one uppercase letter, one lowercase letter, one number, and one special character"
        },
        { status: 400 }
      )
    }

    // For Supabase Auth, we use updateUser to change the password
    const { data, error } = await supabase.auth.updateUser({
      password: sanitizedNewPassword
    })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ 
      message: "Password updated successfully",
      user: data.user 
    })
  } catch (error) {
    console.error("Error changing password:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
