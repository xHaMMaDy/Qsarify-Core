import { type NextRequest, NextResponse } from "next/server"
import { getFlaskUrl, getFlaskHeaders, forwardSetCookie } from "@/lib/flask-proxy"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    
    const headers = await getFlaskHeaders(request, "application/json")
    const response = await fetch(getFlaskUrl("/api/training/train"), {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    })
    
    if (!response.ok) {
      throw new Error(`Flask API returned ${response.status}`)
    }
    
    const data = await response.json()
    const nextResponse = NextResponse.json(data, { status: response.status })
    forwardSetCookie(response, nextResponse)
    
    return nextResponse
  } catch (error) {
    console.error("Error proxying train request to Flask:", error)
    return NextResponse.json({ error: "Training service unavailable" }, { status: 503 })
  }
}
