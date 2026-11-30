import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

function validId(value: string) {
  return /^[0-9a-f-]{36}$/i.test(value)
}

async function getOwnedReport(reportId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { supabase, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) }
  const { data: report, error } = await supabase
    .from("ti_reports")
    .select("id")
    .eq("id", reportId)
    .eq("user_id", user.id)
    .maybeSingle()
  if (error) return { supabase, response: NextResponse.json({ error: "Unable to verify report ownership" }, { status: 500 }) }
  if (!report) return { supabase, response: NextResponse.json({ error: "Report not found" }, { status: 404 }) }
  return { supabase, user, report }
}

export async function GET(_request: Request, { params }: { params: Promise<{ reportId: string }> }) {
  if (!validId((await params).reportId)) return NextResponse.json({ error: "Invalid report ID" }, { status: 400 })
  const result = await getOwnedReport((await params).reportId)
  if ("response" in result) return result.response
  const { data, error } = await result.supabase
    .from("ti_messages")
    .select("id, role, content, citations, confidence, model, created_at")
    .eq("report_id", (await params).reportId)
    .order("created_at", { ascending: true })
  if (error) return NextResponse.json({ error: "Unable to load report chat" }, { status: 500 })
  return NextResponse.json({ messages: data || [] })
}

export async function POST(request: Request, { params }: { params: Promise<{ reportId: string }> }) {
  if (!validId((await params).reportId)) return NextResponse.json({ error: "Invalid report ID" }, { status: 400 })
  const result = await getOwnedReport((await params).reportId)
  if ("response" in result) return result.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 })
  }
  const role = body.role === "assistant" ? "assistant" : body.role === "user" ? "user" : null
  const content = typeof body.content === "string" ? body.content.trim() : ""
  if (!role || !content || content.length > 12000) {
    return NextResponse.json({ error: "role and bounded content are required" }, { status: 400 })
  }
  const citations = Array.isArray(body.citations)
    ? body.citations.filter((value): value is string => typeof value === "string").slice(0, 20)
    : []
  const confidence = typeof body.confidence === "number" && Number.isFinite(body.confidence)
    ? Math.min(Math.max(body.confidence, 0), 1)
    : null
  const model = typeof body.model === "string" ? body.model.slice(0, 200) : null
  const { data, error } = await result.supabase
    .from("ti_messages")
    .insert({ report_id: (await params).reportId, user_id: result.user.id, role, content, citations, confidence, model })
    .select("id, role, content, citations, confidence, model, created_at")
    .single()
  if (error) return NextResponse.json({ error: "Unable to save report chat" }, { status: 500 })
  return NextResponse.json({ message: data }, { status: 201 })
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ reportId: string }> }) {
  if (!validId((await params).reportId)) return NextResponse.json({ error: "Invalid report ID" }, { status: 400 })
  const result = await getOwnedReport((await params).reportId)
  if ("response" in result) return result.response
  const { error } = await result.supabase.from("ti_messages").delete().eq("report_id", (await params).reportId).eq("user_id", result.user.id)
  if (error) return NextResponse.json({ error: "Unable to delete report chat" }, { status: 500 })
  return new Response(null, { status: 204 })
}
