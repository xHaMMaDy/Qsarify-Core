import { type NextRequest, NextResponse } from "next/server"
import { getFlaskHeaders, getFlaskUrl, forwardSetCookie } from "@/lib/flask-proxy"

export async function POST(request: NextRequest) {
  try {
    const body = await request.text()
    const headers = await getFlaskHeaders(request, "application/json")
    const flaskResponse = await fetch(getFlaskUrl("/predict"), {
      method: "POST",
      headers,
      body,
    })

    const responseText = await flaskResponse.text()
    let payload: unknown = {}
    if (responseText) {
      try {
        payload = JSON.parse(responseText)
      } catch {
        payload = { error: "Invalid response from prediction service" }
      }
    }

    const nextResponse = NextResponse.json(payload, { status: flaskResponse.status })
    forwardSetCookie(flaskResponse, nextResponse)
    return nextResponse
  } catch (error) {
    console.error("Error proxying predict request to Flask:", error)
    return NextResponse.json({ error: "Prediction service unavailable" }, { status: 503 })
  }
}
