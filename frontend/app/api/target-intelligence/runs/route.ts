import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

const DEFAULT_WEIGHTS = { biological_relevance: 0.4, evidence_quality: 0.3, qsar_readiness: 0.3 }

export async function POST(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Authentication is required to create a research run" }, { status: 401 })

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 })
  }
  const question = typeof body.question === "string" ? body.question.trim() : ""
  if (question.length < 3 || question.length > 10000) return NextResponse.json({ error: "question must contain 3-10000 characters" }, { status: 400 })

  const weights = body.ranking_weights && typeof body.ranking_weights === "object" ? body.ranking_weights : DEFAULT_WEIGHTS
  const requestedSources = Array.isArray(body.source_types) ? body.source_types.filter((value): value is string => typeof value === "string") : ["europe_pmc", "pubmed", "chembl", "uniprot", "openalex", "crossref"]
  const uploadIds = Array.isArray(body.upload_ids) ? body.upload_ids.filter((value): value is string => typeof value === "string") : []
  const referenceInputs = Array.isArray(body.reference_inputs) ? body.reference_inputs.filter((value): value is string => typeof value === "string") : []
  if (referenceInputs.length > 10 || referenceInputs.some((value) => value.length > 25000)) {
    return NextResponse.json({ error: "At most 10 reference inputs of up to 25000 characters are allowed" }, { status: 400 })
  }

  const { data: capabilityRows } = await supabase.rpc("get_ti_capabilities")
  const limits = Array.isArray(capabilityRows) ? capabilityRows[0] : capabilityRows
  if (!limits || !limits.enabled) return NextResponse.json({ error: "Target Intelligence is not enabled" }, { status: 409 })

  const dayStart = new Date()
  dayStart.setUTCHours(0, 0, 0, 0)
  const { count } = await supabase
    .from("ti_runs")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .gte("created_at", dayStart.toISOString())
  if ((count || 0) >= Number(limits.authenticated_daily_analyses || 20)) {
    return NextResponse.json({ error: "Daily Target Intelligence quota exceeded" }, { status: 429 })
  }

  const { data, error } = await supabase
    .from("ti_runs")
    .insert({
      user_id: user.id,
      question,
      input_type: "free_text",
      access_mode: "authenticated_only",
      status: "created",
      requested_sources: requestedSources,
      ranking_weights: weights,
      upload_ids: uploadIds,
      reference_inputs: referenceInputs,
      progress_stage: "created",
      progress_percent: 0,
      expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    })
    .select("id, status, progress_stage, progress_percent, expires_at, created_at")
    .single()

  if (error || !data) return NextResponse.json({ error: "Unable to create research run" }, { status: 500 })
  return NextResponse.json({ run: data, upload_ids: uploadIds, reference_inputs: referenceInputs }, { status: 202 })
}

export async function GET() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { data, error } = await supabase
    .from("ti_runs")
    .select("id, question, status, progress_stage, progress_percent, warnings, expires_at, created_at, updated_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50)
  if (error) return NextResponse.json({ error: "Unable to load research runs" }, { status: 500 })
  return NextResponse.json({ runs: data || [] })
}
