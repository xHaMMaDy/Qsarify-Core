import { type NextRequest, NextResponse } from "next/server"
import { getFlaskUrl, getFlaskHeaders, forwardSetCookie } from "@/lib/flask-proxy"

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData()
    
    // For FormData, don't set Content-Type (browser sets boundary automatically)
    const headers = await getFlaskHeaders(request)
    const response = await fetch(getFlaskUrl("/api/training/upload"), {
      method: "POST",
      headers,
      body: formData,
    })
    
    if (!response.ok) {
      throw new Error(`Flask API returned ${response.status}`)
    }
    
    const data = await response.json()
    const nextResponse = NextResponse.json(data, { status: response.status })
    forwardSetCookie(response, nextResponse)
    
    return nextResponse
  } catch (error) {
    console.error("Error proxying upload request to Flask:", error)
    return NextResponse.json({ error: "Upload service unavailable" }, { status: 503 })
  }
}