import { type NextRequest, NextResponse } from "next/server"
import { flaskJsonResponse, getFlaskHeaders, getFlaskUrl } from "@/lib/flask-proxy"

export async function POST(request: NextRequest) {
  try {
    const headers = await getFlaskHeaders(request, "application/json")
    const response = await fetch(getFlaskUrl("/predict"), {
      method: "POST",
      headers,
      body: await request.text(),
    })
    return flaskJsonResponse(response)
  } catch (error) {
    console.error("Error proxying prediction:", error)
    return NextResponse.json({ error: "Prediction service unavailable." }, { status: 503 })
  }
}
