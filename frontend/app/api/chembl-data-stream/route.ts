import type { NextRequest } from "next/server"
import { getFlaskUrl, getFlaskHeaders } from "@/lib/flask-proxy"

// Ensure Node runtime (Edge can prematurely close long SSE connections)
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Server route that proxies SSE from your Flask backend to the browser.
 */
export async function GET(req: NextRequest) {
  const qs = new URL(req.url).searchParams.toString()
  const upstream = getFlaskUrl(`/api/chembl-data-stream${qs ? `?${qs}` : ""}`)

  let upstreamRes: Response
  try {
    const authHeaders = await getFlaskHeaders(req)
    upstreamRes = await fetch(upstream, {
      method: "GET",
      headers: {
        ...authHeaders,
        Accept: "text/event-stream",
        Connection: "keep-alive",
        "Cache-Control": "no-cache",
      },
      cache: "no-store",
      keepalive: true,
      signal: req.signal,
    })
  } catch (err) {
    return new Response(
      `event: error\ndata: ${JSON.stringify({ error: String(err) })}\n\n`,
      { status: 502, headers: sseHeaders() },
    )
  }

  if (!upstreamRes.ok || !upstreamRes.body) {
    const bodyText = await upstreamRes.text().catch(() => "")
    return new Response(
      `event: error\ndata: ${JSON.stringify({ status: upstreamRes.status, body: bodyText })}\n\n`,
      { status: 500, headers: sseHeaders() },
    )
  }

  const reader = upstreamRes.body.getReader()
  const te = new TextEncoder()

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          if (value) controller.enqueue(value)
        }
        // Emit a final custom event so the client knows it finished cleanly
        controller.enqueue(te.encode(`event: end\ndata: {}\n\n`))
      } catch (err) {
        controller.enqueue(te.encode(`event: error\ndata: ${JSON.stringify({ error: String(err) })}\n\n`))
      } finally {
        controller.close()
      }
    },
    cancel() {
      try { reader.cancel() } catch {}
    },
  })

  return new Response(stream, { headers: sseHeaders() })
}

function sseHeaders() {
  return {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  }
}