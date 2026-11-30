import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

const UNIPROT_PATTERN = /^[A-Z][0-9][A-Z0-9]{3}[0-9]$/
const CHEMBL_PATTERN = /^CHEMBL\d+$/i

export async function GET() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { data, error } = await supabase
    .from("ti_handoffs")
    .select("id, report_id, target_name, uniprot_accession, chembl_target_id, source_ids, recommended_filters, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50)
  if (error) return NextResponse.json({ error: "Unable to load handoffs" }, { status: 500 })
  return NextResponse.json({ handoffs: data || [] })
}

export async function POST(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Authentication is required for Data Collection handoff" }, { status: 401 })

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 })
  }

  const reportId = typeof body.report_id === "string" && /^[0-9a-f-]{36}$/i.test(body.report_id) ? body.report_id : null
  const targetName = typeof body.target_name === "string" ? body.target_name.trim() : ""
  const uniprot = typeof body.uniprot_accession === "string" ? body.uniprot_accession.trim().toUpperCase() : ""
  const chembl = typeof body.chembl_target_id === "string" ? body.chembl_target_id.trim().toUpperCase() : null
  const sourceIds = Array.isArray(body.source_ids) ? body.source_ids.filter((value): value is string => typeof value === "string").slice(0, 5) : []

  if (!reportId || !targetName || targetName.length > 300 || !UNIPROT_PATTERN.test(uniprot) || (chembl && !CHEMBL_PATTERN.test(chembl))) {
    return NextResponse.json({ error: "A saved report and valid target identifiers are required" }, { status: 400 })
  }

  const { data: report, error: reportError } = await supabase
    .from("ti_reports")
    .select("id, report")
    .eq("id", reportId)
    .eq("user_id", user.id)
    .maybeSingle()
  if (reportError) return NextResponse.json({ error: "Unable to verify report ownership" }, { status: 500 })
  if (!report) return NextResponse.json({ error: "Report not found" }, { status: 404 })

  const reportPayload = report.report as { targets?: Array<Record<string, unknown>>; provenance?: { sources?: Array<Record<string, unknown>> } } | null
  const matchingTarget = (reportPayload?.targets || []).find((candidate) => {
    const identifiers = (candidate.identifiers || {}) as Record<string, unknown>
    return identifiers.uniprot === uniprot && candidate.canonical_name === targetName
  })
  if (!matchingTarget) return NextResponse.json({ error: "Target is not present in the saved report" }, { status: 400 })
  const targetEvidence = new Set(Array.isArray(matchingTarget.evidence) ? matchingTarget.evidence.filter((value): value is string => typeof value === "string") : [])
  const safeSourceIds = sourceIds.filter((sourceId) => targetEvidence.has(sourceId))
  const reportChembl = ((matchingTarget.identifiers || {}) as Record<string, unknown>).chembl_target
  if ((chembl || null) !== (typeof reportChembl === "string" ? reportChembl : null)) {
    return NextResponse.json({ error: "ChEMBL identifier does not match the saved report" }, { status: 400 })
  }

  const { data, error } = await supabase
    .from("ti_handoffs")
    .insert({
      user_id: user.id,
      report_id: reportId,
      target_name: targetName,
      uniprot_accession: uniprot,
      chembl_target_id: chembl || null,
      source_ids: safeSourceIds,
      recommended_filters: { activity_type: "IC50", threshold_nm: 10000 },
    })
    .select("id, report_id, target_name, uniprot_accession, chembl_target_id, source_ids, recommended_filters, created_at")
    .single()
  if (error) return NextResponse.json({ error: "Unable to create Data Collection handoff" }, { status: 500 })
  return NextResponse.json({ handoff: data }, { status: 201 })
}
