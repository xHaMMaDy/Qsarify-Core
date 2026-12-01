import { type NextRequest, NextResponse } from "next/server"
import { flaskJsonResponse, getFlaskUrl, getFlaskHeaders } from "@/lib/flask-proxy"

export async function GET(request: NextRequest) {
  try {
    const headers = await getFlaskHeaders(request)
    const response = await fetch(getFlaskUrl("/api/training/models-and-params"), {
      headers,
      cache: "no-store",
    })
    return flaskJsonResponse(response)
  } catch (error) {
    console.error("Error fetching models and params from Flask:", error)

    // Do not silently replace the server's model registry with a second,
    // potentially stale catalog that advertises configurations that cannot run.
    return NextResponse.json(
      { error: "The training model catalog is unavailable. Start the configured Flask backend and try again." },
      { status: 503 },
    )
  }
}
