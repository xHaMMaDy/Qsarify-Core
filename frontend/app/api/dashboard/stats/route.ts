import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

export async function GET() {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    // Get user profile to get the internal ID
    const { data: profile } = await supabase.from("profiles").select("id").eq("user_id", user.id).single()

    if (!profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 })
    }

    // Get user's predictions count
    const { count: totalPredictions } = await supabase
      .from("predictions")
      .select("*", { count: "exact", head: true })
      .eq("user_id", profile.id)

    // Get user's saved models count
    const { count: savedModels } = await supabase
      .from("saved_models")
      .select("*", { count: "exact", head: true })
      .eq("user_id", profile.id)

    // Calculate success rate
    const { count: completedPredictions } = await supabase
      .from("predictions")
      .select("*", { count: "exact", head: true })
      .eq("user_id", profile.id)
      .eq("status", "completed")

    const successRate = totalPredictions ? Math.round(((completedPredictions || 0) / totalPredictions) * 100) : 0

    // Get last activity
    const { data: lastActivity } = await supabase
      .from("predictions")
      .select("created_at")
      .eq("user_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .single()

    return NextResponse.json({
      totalPredictions: totalPredictions || 0,
      savedModels: savedModels || 0,
      successRate,
      lastActivity: lastActivity?.created_at || null,
    })
  } catch (error) {
    console.error("Error fetching user stats:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
