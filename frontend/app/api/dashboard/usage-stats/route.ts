import { NextResponse, type NextRequest } from "next/server"
import { createServerClient, isSupabaseConfigured } from "@/lib/supabase/server"
import { cookies } from "next/headers"

type PredictionRecord = {
  created_at: string
  status?: string
  model_type?: string
  duration_seconds?: number | null
  duration_ms?: number | null
}

type ModelUsageRecord = {
  model: string
  count: number
}

export async function GET(request: NextRequest) {
  try {
    if (!isSupabaseConfigured) {
      return NextResponse.json({
        dailyPredictions: [],
        modelUsage: [],
        successRate: 0,
        totalTime: 0,
        dataAvailable: false,
      })
    }

    const cookieStore = await cookies()
    const supabase = createServerClient(cookieStore)

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError) {
      console.log("[usage] Authentication failed")
      return NextResponse.json({ error: "Authentication failed" }, { status: 401 })
    }

    if (!user) {
      console.log("[usage] No authenticated user")
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const range = searchParams.get("range") || "7d"

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("id")
      .eq("user_id", user.id)
      .single()

    if (profileError) {
      console.log("[usage] Profile lookup failed")
      return NextResponse.json({ error: "Profile not found" }, { status: 404 })
    }

    if (!profile) {
      console.log("[usage] No profile found")
      return NextResponse.json({ error: "Profile not found" }, { status: 404 })
    }

    // Calculate date range
    const now = new Date()
    const days = range === "7d" ? 7 : range === "30d" ? 30 : 90
    const startDate = new Date(now.getTime() - days * 24 * 60 * 60 * 1000)

    // Get predictions in date range
    const { data: predictions, error: predictionsError } = await supabase
      .from("predictions")
      .select("*")
      .eq("user_id", profile.id)
      .gte("created_at", startDate.toISOString())
      .order("created_at", { ascending: true })

    if (predictionsError) {
      console.log("[usage] Prediction lookup failed")
      // Return empty data instead of error for missing predictions table
      const emptyData = {
        dailyPredictions: Array.from({ length: days }, (_, i) => ({
          date: new Date(startDate.getTime() + i * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
          count: 0,
        })),
        modelUsage: [],
        successRate: 0,
        totalTime: 0,
      }
      return NextResponse.json(emptyData)
    }

    const predictionRows: PredictionRecord[] = (predictions ?? []) as PredictionRecord[]

    // Generate daily predictions data
    const dailyPredictions: Array<{ date: string; count: number }> = []
    for (let i = 0; i < days; i++) {
      const date = new Date(startDate.getTime() + i * 24 * 60 * 60 * 1000)
      const dateStr = date.toISOString().split("T")[0]
      const count = predictionRows.filter((p) => p.created_at.startsWith(dateStr)).length
      dailyPredictions.push({ date: dateStr, count })
    }

    // Generate model usage data
    const modelUsage: ModelUsageRecord[] =
      predictionRows.reduce((acc: ModelUsageRecord[], pred) => {
        const existing = acc.find((m) => m.model === pred.model_type)
        if (existing) {
          existing.count++
        } else {
          acc.push({ model: pred.model_type || "Unknown", count: 1 })
        }
        return acc
      }, [])

    // Calculate success rate
    const completedPredictions = predictionRows.filter((p) => p.status === "completed").length
    const successRate = predictionRows.length ? Math.round((completedPredictions / predictionRows.length) * 100) : 0

    // Use measured duration fields when the database provides them. Never infer
    // elapsed time from a fixed placeholder value.
    const totalTime = predictionRows.reduce((sum, prediction) => {
      if (typeof prediction.duration_seconds === "number") return sum + prediction.duration_seconds
      if (typeof prediction.duration_ms === "number") return sum + prediction.duration_ms / 1000
      return sum
    }, 0)

    return NextResponse.json({
      dailyPredictions,
      modelUsage,
      successRate,
      totalTime,
      dataAvailable: true,
    })
  } catch (error) {
    console.error("[usage] Error fetching usage stats")
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
