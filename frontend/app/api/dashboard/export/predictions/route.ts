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

    // Fetch user's predictions
    const { data: predictions, error } = await supabase
      .from("predictions")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })

    if (error) {
      return NextResponse.json({ error: "Failed to fetch predictions" }, { status: 500 })
    }

    let content: string
    let contentType: string
    let filename: string

    switch (format) {
      case "csv":
        content = generateCSV(predictions)
        contentType = "text/csv"
        filename = `predictions_${new Date().toISOString().split("T")[0]}.csv`
        break
      case "json":
        content = JSON.stringify(predictions, null, 2)
        contentType = "application/json"
        filename = `predictions_${new Date().toISOString().split("T")[0]}.json`
        break
      case "pdf":
        content = await generatePDF(predictions)
        contentType = "application/pdf"
        filename = `predictions_${new Date().toISOString().split("T")[0]}.pdf`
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

function generateCSV(predictions: any[]): string {
  if (predictions.length === 0) return "No data available"

  const headers = ["ID", "Model Type", "Status", "Created At", "Completed At", "Results"]
  const rows = predictions.map((p) => [
    p.id,
    p.model_type,
    p.status,
    p.created_at,
    p.completed_at || "",
    typeof p.results === "object" ? JSON.stringify(p.results) : p.results || "",
  ])

  return [headers, ...rows]
    .map((row) => row.map((field) => `"${String(field).replace(/"/g, '""')}"`).join(","))
    .join("\n")
}

async function generatePDF(predictions: any[]): Promise<string> {
  // Simple PDF generation - in production, use a proper PDF library like jsPDF
  const content = `
    QSAR Predictions Report
    Generated: ${new Date().toISOString()}
    
    Total Predictions: ${predictions.length}
    
    ${predictions
      .map(
        (p) => `
    ID: ${p.id}
    Model: ${p.model_type}
    Status: ${p.status}
    Created: ${p.created_at}
    Results: ${typeof p.results === "object" ? JSON.stringify(p.results, null, 2) : p.results || "N/A"}
    ---
    `,
      )
      .join("\n")}
  `

  return content
}
