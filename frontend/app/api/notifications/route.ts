import { NextResponse } from "next/server"
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server"

export async function GET() {
  try {
    // If Supabase is not configured, return empty notifications to avoid noisy errors
    if (!isSupabaseConfigured) {
      return NextResponse.json({ notifications: [] })
    }

    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    // For polling endpoints, treat unauthenticated as empty list instead of error
    if (!user) {
      return NextResponse.json({ notifications: [] })
    }

    // Get user profile to get the internal ID
    const { data: profile } = await supabase.from("profiles").select("id").eq("user_id", user.id).single()

    // If profile is missing, return empty list rather than 404 to avoid repeated errors from polling
    if (!profile) {
      return NextResponse.json({ notifications: [] })
    }

    // Get user's notifications
    const { data: notifications, error } = await supabase
      .from("notifications")
      .select("*")
      .eq("user_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(20)

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ notifications: notifications || [] })
  } catch (error) {
    console.error("Error fetching notifications:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { title, message, type, related_id, related_type } = await request.json()

    if (!title || !message) {
      return NextResponse.json({ error: "Title and message are required" }, { status: 400 })
    }

    // Get user profile to get the internal ID
    const { data: profile } = await supabase.from("profiles").select("id").eq("user_id", user.id).single()

    if (!profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 })
    }

    // Create notification
    const { data: notification, error } = await supabase
      .from("notifications")
      .insert({
        user_id: profile.id,
        title,
        message,
        type: type || "info",
        related_id,
        related_type,
      })
      .select()
      .single()

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ notification })
  } catch (error) {
    console.error("Error creating notification:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
