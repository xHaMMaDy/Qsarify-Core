import { NextRequest, NextResponse } from "next/server"
import { getFlaskHeaders, getFlaskUrl } from "@/lib/flask-proxy"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null)
  if (!body || typeof body.target_name !== "string" || !body.target_name.trim()) return NextResponse.json({ error: "target_name is required" }, { status: 400 })
  const upstream = await fetch(getFlaskUrl("/api/target-intelligence/study-name"), { method: "POST", headers: await getFlaskHeaders(request, "application/json"), body: JSON.stringify({ target_name: body.target_name, research_question: typeof body.research_question === "string" ? body.research_question : "" }), cache: "no-store", signal: request.signal })
  const payload = await upstream.json().catch(() => ({ error: "Study-name suggestion returned an invalid response" }))
  return NextResponse.json(payload, { status: upstream.status })
}
