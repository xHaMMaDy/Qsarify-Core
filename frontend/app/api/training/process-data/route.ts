import { type NextRequest, NextResponse } from "next/server"
import { getFlaskUrl, getFlaskHeaders, forwardSetCookie } from "@/lib/flask-proxy"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    
    const headers = await getFlaskHeaders(request, "application/json")
    const response = await fetch(getFlaskUrl("/api/training/process-data"), {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    })
    
    const data = await response.json()
    
    if (!response.ok) {
      return NextResponse.json(data, { status: response.status })
    }
    const nextResponse = NextResponse.json(data, { status: response.status })
    forwardSetCookie(response, nextResponse)
    
    return nextResponse
  } catch (error) {
    console.error("Error proxying process-data request to Flask:", error)
    return NextResponse.json({ error: "Data processing service unavailable" }, { status: 503 })
  }
}
