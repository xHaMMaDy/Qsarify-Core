import { type NextRequest, NextResponse } from "next/server"
import { flaskJsonResponse, getFlaskHeaders, getFlaskUrl } from "@/lib/flask-proxy"

export async function POST(request: NextRequest) {
  try {
    const headers = await getFlaskHeaders(request, "application/json")
    const response = await fetch(getFlaskUrl("/api/training/process-data"), {
      method: "POST",
      headers,
      body: await request.text(),
    })
    return flaskJsonResponse(response)
  } catch (error) {
    console.error("Error proxying data processing:", error)
    return NextResponse.json({ error: "Data processing service unavailable." }, { status: 503 })
  }
}
