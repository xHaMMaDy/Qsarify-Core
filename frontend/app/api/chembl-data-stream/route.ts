import { type NextRequest, NextResponse } from "next/server"
import { flaskJsonResponse, getFlaskHeaders, getFlaskUrl } from "@/lib/flask-proxy"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  try {
    const headers = await getFlaskHeaders(request)
    const upstream = await fetch(getFlaskUrl(`/api/chembl-data-stream${request.nextUrl.search}`), {
      headers: { ...headers, Accept: "text/event-stream" },
      cache: "no-store",
      signal: request.signal,
    })
    if (!upstream.ok || !upstream.body || !upstream.headers.get("content-type")?.includes("text/event-stream")) {
      return flaskJsonResponse(upstream)
    }

    const stream = upstream.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      flush(controller) {
        controller.enqueue(new TextEncoder().encode("event: end\ndata: {}\n\n"))
      },
    }))
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    })
  } catch {
    return NextResponse.json({ error: "ChEMBL collection service unavailable." }, { status: 502 })
  }
}
