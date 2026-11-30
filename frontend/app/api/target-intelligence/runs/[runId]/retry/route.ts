import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

export async function POST(_request: Request, { params }: { params: Promise<{ runId: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { data: current, error: readError } = await supabase
    .from("ti_runs")
    .select("id, attempt_count, status")
    .eq("id", (await params).runId)
    .eq("user_id", user.id)
    .maybeSingle()
  if (readError || !current) return NextResponse.json({ error: "Run not found" }, { status: 404 })
  if (!["failed", "expired", "cancelled"].includes(current.status)) return NextResponse.json({ error: "Only failed, expired, or cancelled runs can be retried" }, { status: 409 })
  if ((current.attempt_count || 0) >= 3) return NextResponse.json({ error: "Retry limit reached for this run" }, { status: 429 })
  const { data, error } = await supabase
    .from("ti_runs")
    .update({ status: "created", progress_stage: "created", progress_percent: 0, last_error: null, cancelled_at: null, attempt_count: (current.attempt_count || 0) + 1, expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString() })
    .eq("id", (await params).runId)
    .eq("user_id", user.id)
    .select("id, status, progress_stage, progress_percent, attempt_count, expires_at")
    .single()
  if (error) return NextResponse.json({ error: "Unable to retry run" }, { status: 500 })
  return NextResponse.json({ run: data }, { status: 202 })
}
