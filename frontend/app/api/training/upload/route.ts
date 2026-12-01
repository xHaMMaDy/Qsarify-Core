import { type NextRequest, NextResponse } from "next/server"
import { flaskJsonResponse, getFlaskHeaders, getFlaskUrl } from "@/lib/flask-proxy"

export async function POST(request: NextRequest) {
  try {
    const headers = await getFlaskHeaders(request)
    const response = await fetch(getFlaskUrl("/api/training/upload"), {
      method: "POST",
      headers,
      body: await request.formData(),
    })
    return flaskJsonResponse(response)
  } catch (error) {
    console.error("Error proxying upload:", error)
    return NextResponse.json({ error: "Upload service unavailable." }, { status: 503 })
  }
}