import { type NextRequest, NextResponse } from "next/server"
import { createServerClient } from "@/lib/supabase/server"
import { cookies } from "next/headers"

export async function GET(request: NextRequest) {
  try {
    const cookieStore = await cookies()
    const supabase = createServerClient(cookieStore)

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const format = searchParams.get("format") || "csv"

    // Fetch user statistics
    const [predictionsResult, modelsResult, usageResult] = await Promise.all([
      supabase.from("predictions").select("*").eq("user_id", user.id),
      supabase.from("user_models").select("*").eq("user_id", user.id),
      supabase.from("usage_statistics").select("*").eq("user_id", user.id).single(),
    ])

    const stats = {
      total_predictions: predictionsResult.data?.length || 0,
      successful_predictions:
        predictionsResult.data?.filter((p: { status?: string }) => p.status === "completed").length || 0,
      total_models: modelsResult.data?.length || 0,
      public_models: modelsResult.data?.filter((m: { visibility?: string }) => m.visibility === "public").length || 0,
      usage_stats: usageResult.data || {},
      export_date: new Date().toISOString(),
    }

    let content: string
    let contentType: string
    let filename: string

    switch (format) {
      case "csv":
        content = generateStatsCSV(stats)
        contentType = "text/csv"
        filename = `usage_stats_${new Date().toISOString().split("T")[0]}.csv`
        break
      case "json":
        content = JSON.stringify(stats, null, 2)
        contentType = "application/json"
        filename = `usage_stats_${new Date().toISOString().split("T")[0]}.json`
        break
      default:
        return NextResponse.json({ error: "Invalid format" }, { status: 400 })
    }

    return new NextResponse(content, {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    })
  } catch (error) {
    console.error("Export error:", error)
    return NextResponse.json({ error: "Export failed" }, { status: 500 })
  }
}

function generateStatsCSV(stats: any): string {
  const data = [
    ["Metric", "Value"],
    ["Total Predictions", stats.total_predictions],
    ["Successful Predictions", stats.successful_predictions],
    ["Total Models", stats.total_models],
    ["Public Models", stats.public_models],
    ["Export Date", stats.export_date],
  ]

  return data.map((row) => row.map((field) => `"${String(field).replace(/"/g, '""')}"`).join(",")).join("\n")
}
