import { type NextRequest, NextResponse } from "next/server"
import { flaskJsonResponse, getFlaskHeaders, getFlaskUrl } from "@/lib/flask-proxy"

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ taskId: string }> },
) {
  try {
    const { taskId } = await params
    const headers = await getFlaskHeaders(request)
    const response = await fetch(getFlaskUrl(`/task-status/${encodeURIComponent(taskId)}`), {
      headers,
      cache: "no-store",
    })
    return flaskJsonResponse(response)
  } catch (error) {
    console.error("Error getting task status:", error)
    return NextResponse.json({ error: "Training status service unavailable." }, { status: 503 })
  }
}