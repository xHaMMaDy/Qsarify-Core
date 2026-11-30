import { NextResponse, type NextRequest } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { sanitizeInput, isValidEmail, isValidName, validateSession } from "@/lib/utils/validation"

export async function GET() {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    // Get user profile
    const { data: profile, error } = await supabase.from("profiles").select("*").eq("user_id", user.id).single()

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ profile })
  } catch (error) {
    console.error("Error fetching profile:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await request.json()
    const { title, first_name, last_name, email } = body

    // Enhanced input validation and sanitization
    const sanitizedData: any = {}
    
    if (title !== undefined) {
      const sanitizedTitle = sanitizeInput(title?.toString() || '')
      sanitizedData.title = sanitizedTitle.slice(0, 50) || null
    }
    
    let sanitizedFirstName: string | undefined
    let sanitizedLastName: string | undefined

    if (first_name !== undefined) {
      sanitizedFirstName = sanitizeInput(first_name?.toString() || '')
      if (!sanitizedFirstName || !isValidName(sanitizedFirstName)) {
        return NextResponse.json(
          { error: "First name is required and must contain only letters, spaces, hyphens, and apostrophes" },
          { status: 400 }
        )
      }
      sanitizedData.first_name = sanitizedFirstName
    }
    
    if (last_name !== undefined) {
      sanitizedLastName = sanitizeInput(last_name?.toString() || '')
      if (!sanitizedLastName || !isValidName(sanitizedLastName)) {
        return NextResponse.json(
          { error: "Last name is required and must contain only letters, spaces, hyphens, and apostrophes" },
          { status: 400 }
        )
      }
      sanitizedData.last_name = sanitizedLastName
    }
    
    if (email !== undefined) {
      const sanitizedEmail = sanitizeInput(email?.toString() || '')
      if (!sanitizedEmail || !isValidEmail(sanitizedEmail)) {
        return NextResponse.json(
          { error: "Valid email is required" },
          { status: 400 }
        )
      }
      
      sanitizedData.email = sanitizedEmail
      
      // Update email in Supabase Auth
      const { error: authError } = await supabase.auth.updateUser({
        email: sanitizedEmail
      })
      
      if (authError) {
        console.error("Auth email update error:", authError)
        return NextResponse.json(
          { error: "Failed to update email in authentication system" },
          { status: 500 }
        )
      }
    }

    // Keep full_name in sync when first/last name change
    if (sanitizedFirstName !== undefined || sanitizedLastName !== undefined) {
      // Fetch existing names to compose if one side missing
      const { data: existingProfile, error: existingErr } = await supabase
        .from("profiles")
        .select("first_name, last_name")
        .eq("user_id", user.id)
        .single()
      if (existingErr) {
        console.error("Failed to load existing profile for full_name composition:", existingErr)
      }
      const finalFirst = sanitizedFirstName ?? existingProfile?.first_name ?? ''
      const finalLast = sanitizedLastName ?? existingProfile?.last_name ?? ''
      const fullName = `${finalFirst}${finalFirst && finalLast ? ' ' : ''}${finalLast}`.trim() || null
      sanitizedData.full_name = fullName
    }

    // Update user profile with robust fallback if schema mismatch occurs
    const updateQuery = supabase
      .from("profiles")
      .update(sanitizedData)
      .eq("user_id", user.id)
      .select()
      .single()

    let { data, error } = await updateQuery

    if (error) {
      // Handle undefined column (schema not refreshed) error gracefully
      const errCode = (error as any)?.code || (error as any)?.details || (error as any)?.hint
      if (errCode === '42703' || (error as any)?.message?.includes('column') && (error as any)?.message?.includes('does not exist')) {
        console.warn("Profiles update failed due to undefined column. Retrying without name fields. Original error:", error)
        const fallbackData = { ...sanitizedData }
        delete (fallbackData as any).first_name
        delete (fallbackData as any).last_name
        delete (fallbackData as any).full_name
        const { data: data2, error: err2 } = await supabase
          .from("profiles")
          .update(fallbackData)
          .eq("user_id", user.id)
          .select()
          .single()
        if (!err2) {
          return NextResponse.json({ profile: data2, warning: "Profile updated without name fields due to schema mismatch. Please refresh Supabase schema/migrations and try again." })
        }
        // If fallback also fails, return original error
        return NextResponse.json({ error: error.message }, { status: 400 })
      }
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ profile: data })
  } catch (error) {
    console.error("Error updating profile:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
