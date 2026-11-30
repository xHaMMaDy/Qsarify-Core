import { NextResponse, type NextRequest } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { getFlaskHeaders, getFlaskUrl } from "@/lib/flask-proxy"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function validId(value: string) {
  return /^[0-9a-f-]{36}$/i.test(value)
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ runId: string }> }) {
  if (!validId((await params).runId)) return NextResponse.json({ error: "Invalid run ID" }, { status: 400 })
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data: run, error: runError } = await supabase
    .from("ti_runs")
    .select("id, user_id, question, requested_sources, ranking_weights, status, upload_ids")
    .eq("id", (await params).runId)
    .eq("user_id", user.id)
    .maybeSingle()
  if (runError) return NextResponse.json({ error: "Unable to load run" }, { status: 500 })
  if (!run) return NextResponse.json({ error: "Run not found" }, { status: 404 })
  if (!["created", "failed"].includes(run.status)) return NextResponse.json({ error: `Run is already ${run.status}` }, { status: 409 })

  await supabase.from("ti_runs").update({ status: "retrieving", progress_stage: "retrieving", progress_percent: 15 }).eq("id", run.id).eq("user_id", user.id)

  try {
    const headers = await getFlaskHeaders(request, "application/json")
    const upstream = await fetch(getFlaskUrl("/api/target-intelligence/search"), {
      method: "POST",
      headers,
      body: JSON.stringify({
        question: run.question,
        max_targets: 10,
        source_limit: 10,
        source_types: run.requested_sources,
        ranking_weights: run.ranking_weights,
        upload_ids: run.upload_ids || [],
      }),
      cache: "no-store",
      signal: request.signal,
    })
    const report = await upstream.json()
    if (!upstream.ok) throw new Error(report.error || "Target retrieval failed")
    if (report.query_intent && report.query_intent.status !== "SUPPORTED") {
      await supabase.from("ti_runs").update({ status: "completed", progress_stage: "clarification", progress_percent: 100 }).eq("id", run.id).eq("user_id", user.id)
      return NextResponse.json({ run_id: run.id, query_intent: report.query_intent })
    }

    await supabase.from("ti_runs").update({ status: "generating_report", progress_stage: "generating_report", progress_percent: 85 }).eq("id", run.id).eq("user_id", user.id)
    const { data: saved, error: reportError } = await supabase
      .from("ti_reports")
      .insert({ run_id: run.id, user_id: user.id, report_version: report.report_version || "ti-retrieval-v1", report })
      .select("id, run_id, report_version, report, created_at, updated_at")
      .single()
    if (reportError || !saved) throw new Error("Unable to persist report")

    await supabase.from("ti_runs").update({ status: "completed", progress_stage: "completed", progress_percent: 100 }).eq("id", run.id).eq("user_id", user.id)
    return NextResponse.json({ run_id: run.id, report: saved })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Target Intelligence execution failed"
    await supabase.from("ti_runs").update({ status: "failed", progress_stage: "failed", warnings: [{ code: "execution_failure", message: message.slice(0, 500) }] }).eq("id", run.id).eq("user_id", user.id)
    return NextResponse.json({ error: message }, { status: 502 })
  }
}
