import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { isAdmin } from "@/lib/admin/admin-utils"

const PROVIDERS = ["openrouter", "openai", "azure", "anthropic"] as const
type Provider = (typeof PROVIDERS)[number]

const SECRET_ENV_BY_PROVIDER: Record<Provider, string> = {
  openrouter: "OPENROUTER_API_KEY",
  openai: "OPENAI_API_KEY",
  azure: "AZURE_OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
}

function providerStatus() {
  return Object.fromEntries(
    PROVIDERS.map((provider) => [provider, Boolean(process.env[SECRET_ENV_BY_PROVIDER[provider]])]),
  )
}

async function requireAdmin() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) return { supabase, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) }
  if (!(await isAdmin(user.id))) {
    return { supabase, response: NextResponse.json({ error: "Admin access required" }, { status: 403 }) }
  }
  return { supabase, user }
}

export async function GET() {
  const result = await requireAdmin()
  if ("response" in result) return result.response

  const { data, error } = await result.supabase
    .from("ti_admin_settings")
    .select("*")
    .eq("setting_key", "global")
    .maybeSingle()

  if (error) {
    return NextResponse.json({ error: "Target Intelligence settings are not installed" }, { status: 503 })
  }

  return NextResponse.json({ settings: data, provider_status: providerStatus() })
}

export async function PATCH(request: Request) {
  const result = await requireAdmin()
  if ("response" in result) return result.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 })
  }

  if ("api_keys" in body || "apiKeys" in body) {
    return NextResponse.json(
      { error: "Provider API keys are deployment secrets and cannot be stored through this endpoint" },
      { status: 400 },
    )
  }

  const patch: Record<string, unknown> = {}
  const booleanFields = ["enabled", "target_modeling_workspace_v2"]
  const integerFields = [
    "public_daily_analyses",
    "authenticated_daily_analyses",
    "public_daily_chat_requests",
    "authenticated_daily_chat_requests",
    "max_response_tokens",
    "max_uploads_per_analysis",
    "max_upload_bytes",
    "report_retention_days",
    "temporary_input_retention_minutes",
  ]

  for (const field of booleanFields) {
    if (field in body && typeof body[field] === "boolean") patch[field] = body[field]
  }
  for (const field of integerFields) {
    if (field in body && Number.isInteger(body[field])) patch[field] = body[field]
  }

  if ("access_mode" in body && (body.access_mode === "public" || body.access_mode === "authenticated_only")) {
    patch.access_mode = body.access_mode
  }

  if ("chat_layout" in body && (body.chat_layout === "inline" || body.chat_layout === "docked")) {
    patch.chat_layout = body.chat_layout
  }

  if ("provider_primary" in body && PROVIDERS.includes(body.provider_primary as Provider)) {
    patch.provider_primary = body.provider_primary
  }

  if ("provider_fallbacks" in body && Array.isArray(body.provider_fallbacks)) {
    const fallbacks = body.provider_fallbacks.filter((value): value is Provider => PROVIDERS.includes(value as Provider))
    patch.provider_fallbacks = fallbacks
  }

  if ("allowed_models" in body && Array.isArray(body.allowed_models)) {
    const models = body.allowed_models.filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    patch.allowed_models = models
  }

  if ("monthly_budget_alert_percentages" in body && Array.isArray(body.monthly_budget_alert_percentages)) {
    const alerts = body.monthly_budget_alert_percentages.filter(
      (value): value is number => typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 100,
    )
    if (alerts.length > 0) patch.monthly_budget_alert_percentages = alerts
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "No valid non-secret settings supplied" }, { status: 400 })
  }

  const { data, error } = await result.supabase
    .from("ti_admin_settings")
    .upsert({ setting_key: "global", ...patch }, { onConflict: "setting_key" })
    .select("*")
    .single()

  if (error) {
    console.error("[target-intelligence] settings update failed", { code: error.code, message: error.message })
    return NextResponse.json({ error: "Unable to save Target Intelligence settings" }, { status: 500 })
  }

  await result.supabase.from("ti_audit_events").insert({
    actor_user_id: result.user.id,
    event_type: "target_intelligence_settings_updated",
    target_key: "global",
    details: { changed_fields: Object.keys(patch) },
  })

  return NextResponse.json({ settings: data, provider_status: providerStatus() })
}
