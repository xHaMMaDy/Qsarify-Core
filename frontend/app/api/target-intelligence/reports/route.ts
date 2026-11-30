import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

export async function GET() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data, error } = await supabase
    .from("ti_reports")
    .select("id, run_id, report_version, report, created_at, updated_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })

  if (error) return NextResponse.json({ error: "Unable to load reports" }, { status: 500 })
  return NextResponse.json({ reports: data || [] })
}

export async function POST(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Authentication is required to save reports" }, { status: 401 })

  let body: { report?: Record<string, unknown> }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 })
  }

  const report = body.report
  const query = report?.query as Record<string, unknown> | undefined
  const question = typeof query?.question === "string" ? query.question.trim() : ""
  if (!report || !question || question.length > 10000) {
    return NextResponse.json({ error: "A valid report with a bounded query is required" }, { status: 400 })
  }

  const provenance = (report.provenance as Record<string, unknown> | undefined) || {}
  const reportVersion = typeof report.report_version === "string" ? report.report_version : "ti-retrieval-v1"
  const ranking = (provenance.ranking as Record<string, unknown> | undefined) || {}
  const sourceTypes = Array.isArray(provenance.source_types_requested) ? provenance.source_types_requested : []
  const provider = provenance.provider && typeof provenance.provider === "object" ? provenance.provider : {}

  const { data: run, error: runError } = await supabase
    .from("ti_runs")
    .insert({
      user_id: user.id,
      question,
      input_type: "free_text",
      access_mode: "authenticated_only",
      status: "completed",
      requested_sources: sourceTypes,
      ranking_weights: ranking.weights || { biological_relevance: 0.4, evidence_quality: 0.3, qsar_readiness: 0.3 },
      provider_route: provider,
      progress_stage: "completed",
      progress_percent: 100,
    })
    .select("id")
    .single()

  if (runError || !run) return NextResponse.json({ error: "Unable to create report run" }, { status: 500 })

  const { data: saved, error: reportError } = await supabase
    .from("ti_reports")
    .insert({ run_id: run.id, user_id: user.id, report_version: reportVersion, report })
    .select("id, run_id, report_version, report, created_at, updated_at")
    .single()

  if (reportError || !saved) {
    await supabase.from("ti_runs").delete().eq("id", run.id)
    return NextResponse.json({ error: "Unable to save report" }, { status: 500 })
  }

  return NextResponse.json({ report: saved }, { status: 201 })
}
