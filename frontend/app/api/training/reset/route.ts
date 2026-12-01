import { type NextRequest, NextResponse } from "next/server"
import { flaskJsonResponse, getFlaskHeaders, getFlaskUrl } from "@/lib/flask-proxy"

export async function POST(request: NextRequest) {
  try {
    const response = await fetch(getFlaskUrl("/api/training/reset"), {
      method: "POST",
      headers: await getFlaskHeaders(request),
    })
    return flaskJsonResponse(response)
  } catch (error) {
    console.error("Error proxying training reset:", error)
    return NextResponse.json({ error: "Training reset service unavailable." }, { status: 503 })
  }
}
