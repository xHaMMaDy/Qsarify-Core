import { type NextRequest, NextResponse } from "next/server"
import { flaskJsonResponse, getFlaskUrl, getFlaskHeaders, forwardSetCookie } from "@/lib/flask-proxy"

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ model: string }> },
) {
  const headers = { "Cache-Control": "private, no-store" }
  const { model } = await params
  const query = request.nextUrl.searchParams
  const ids = query.getAll("task_id")
  const history = query.getAll("history")
  if (ids.length !== 1 || !ids[0] || query.has("model_name") ||
      (history.length && (history.length !== 1 || history[0] !== "1"))) {
    return NextResponse.json({ error: "The requested fit is unavailable." }, { status: 404, headers })
  }
  const upstream = new URLSearchParams({ model_name: model, task_id: ids[0] })
  if (history.length) upstream.set("history", "1")
  try {
    const file = await fetch(getFlaskUrl("/download-tuning-report?" + upstream), {
      headers: await getFlaskHeaders(request),
      cache: "no-store",
    })
    const disposition = file.headers.get("content-disposition")
    if (file.status !== 200 || !disposition?.startsWith("attachment") || !disposition.includes(ids[0])) {
      const error = flaskJsonResponse(file)
      error.headers.set("Cache-Control", headers["Cache-Control"])
      return error
    }
    const response = new NextResponse(file.body, { headers })
    response.headers.set("Content-Type", file.headers.get("content-type") || "application/octet-stream")
    response.headers.set("Content-Disposition", disposition)
    forwardSetCookie(file, response)
    return response
  } catch {
    return NextResponse.json({ error: "Download service unavailable." }, { status: 503, headers })
  }
}
