import { type NextRequest, NextResponse } from "next/server"
import { getFlaskHeaders, getFlaskUrl, forwardSetCookie } from "@/lib/flask-proxy"

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData()
    const response = await fetch(getFlaskUrl("/ModelPlayground/predict"), {
      method: "POST",
      headers: await getFlaskHeaders(request),
      body: formData,
    })
    const data = await response.json().catch(() => ({ error: "Prediction service returned an invalid response" }))
    const nextResponse = NextResponse.json(data, { status: response.status })
    forwardSetCookie(response, nextResponse)
    return nextResponse
  } catch (error) {
    console.error("Model Playground Error:", error)
    return NextResponse.json({ error: "Prediction service unavailable" }, { status: 503 })
  }
}
