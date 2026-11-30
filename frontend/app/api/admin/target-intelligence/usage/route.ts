import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { isAdmin } from "@/lib/admin/admin-utils"

const MAX_DAYS = 90

export async function GET(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (!(await isAdmin(user.id))) return NextResponse.json({ error: "Admin access required" }, { status: 403 })

  const url = new URL(request.url)
  const parsedDays = Number.parseInt(url.searchParams.get("days") || "30", 10)
  const days = Number.isFinite(parsedDays) ? Math.min(Math.max(parsedDays, 1), MAX_DAYS) : 30
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()

  const { data, error } = await supabase
    .from("ti_usage_events")
    .select("created_at,event_type,provider,model,input_tokens,output_tokens,estimated_cost")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(10000)

  if (error) {
    console.error("[target-intelligence] usage query failed", { code: error.code, message: error.message })
    return NextResponse.json({ error: "Unable to load Target Intelligence usage" }, { status: 503 })
  }

  const totals = { events: 0, input_tokens: 0, output_tokens: 0, estimated_cost: 0 }
  const byModel = new Map<string, { events: number; input_tokens: number; output_tokens: number; estimated_cost: number }>()
  const byProvider = new Map<string, { events: number; input_tokens: number; output_tokens: number; estimated_cost: number }>()
  const daily = new Map<string, { events: number; input_tokens: number; output_tokens: number }>()

  for (const row of data || []) {
    const input = Number(row.input_tokens || 0)
    const output = Number(row.output_tokens || 0)
    const cost = Number(row.estimated_cost || 0)
    const model = row.model || "unknown"
    const provider = row.provider || "unknown"
    const day = String(row.created_at || "").slice(0, 10) || "unknown"

    totals.events += 1
    totals.input_tokens += input
    totals.output_tokens += output
    totals.estimated_cost += cost

    for (const [map, key] of [[byModel, model], [byProvider, provider]] as const) {
      const current = map.get(key) || { events: 0, input_tokens: 0, output_tokens: 0, estimated_cost: 0 }
      current.events += 1
      current.input_tokens += input
      current.output_tokens += output
      current.estimated_cost += cost
      map.set(key, current)
    }

    const currentDay = daily.get(day) || { events: 0, input_tokens: 0, output_tokens: 0 }
    currentDay.events += 1
    currentDay.input_tokens += input
    currentDay.output_tokens += output
    daily.set(day, currentDay)
  }

  const serialize = (map: Map<string, unknown>) => Object.fromEntries(map.entries())
  return NextResponse.json({
    window_days: days,
    since,
    totals,
    by_model: serialize(byModel),
    by_provider: serialize(byProvider),
    daily: serialize(new Map([...daily.entries()].sort(([a], [b]) => a.localeCompare(b)))),
    note: "Estimated cost is zero when the provider does not return a persisted cost field.",
  })
}
