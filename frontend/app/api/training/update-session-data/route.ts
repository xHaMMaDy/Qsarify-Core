import { type NextRequest, NextResponse } from "next/server"
import { flaskJsonResponse, getFlaskHeaders, getFlaskUrl } from "@/lib/flask-proxy"

export async function POST(request: NextRequest) {
  try {
    const headers = await getFlaskHeaders(request, "application/json")
    const response = await fetch(getFlaskUrl("/api/training/update-session-data"), {
      method: "POST",
      headers,
      body: await request.text(),
    })
    return flaskJsonResponse(response)
  } catch (error) {
    console.error("Error proxying session update:", error)
    return NextResponse.json({ error: "Session update service unavailable." }, { status: 503 })
  }
}