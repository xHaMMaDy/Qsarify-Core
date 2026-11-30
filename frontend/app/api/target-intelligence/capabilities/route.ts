import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

const SAFE_DEFAULTS = {
  enabled: false,
  access_mode: "authenticated_only",
  chat_layout: "inline",
  target_modeling_workspace_v2: false,
  anonymous_daily_limit: 10,
  authenticated_daily_limit: 20,
  max_uploads_per_analysis: 10,
  max_upload_bytes: 20 * 1024 * 1024,
  supported_inputs: ["question", "pdf", "doi", "pmid", "url", "text"],
  supported_sources: ["europe_pmc", "pubmed", "chembl", "uniprot", "openalex", "crossref"],
}

export async function GET() {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc("get_ti_capabilities")

    const settings = Array.isArray(data) ? data[0] : data
    if (error || !settings) {
      return NextResponse.json({ ...SAFE_DEFAULTS, configuration_pending: true })
    }

    return NextResponse.json({
      enabled: settings.enabled,
      access_mode: settings.access_mode,
      chat_layout: settings.chat_layout || "inline",
      target_modeling_workspace_v2: settings.target_modeling_workspace_v2 === true,
      anonymous_daily_limit: settings.public_daily_analyses,
      authenticated_daily_limit: settings.authenticated_daily_analyses,
      max_uploads_per_analysis: settings.max_uploads_per_analysis,
      max_upload_bytes: settings.max_upload_bytes,
      supported_inputs: SAFE_DEFAULTS.supported_inputs,
      supported_sources: SAFE_DEFAULTS.supported_sources,
      configuration_pending: false,
    })
  } catch {
    return NextResponse.json({ ...SAFE_DEFAULTS, configuration_pending: true })
  }
}
