import { type NextRequest, NextResponse } from "next/server"
import { getFlaskUrl, getFlaskHeaders } from "@/lib/flask-proxy"

export async function GET(request: NextRequest) {
  try {
    const headers = await getFlaskHeaders(request)
    const response = await fetch(getFlaskUrl("/api/training/models-and-params"), {
      headers,
      cache: "no-store",
    })
    const data = await response.json().catch(() => null)

    if (!response.ok || !data || !Array.isArray(data.models) || !data.hyperparameters) {
      throw new Error(`Flask model catalog returned an invalid response (${response.status})`)
    }

    return NextResponse.json(data)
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
