import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Authentication is required" }, { status: 401 })
  const result = await supabase.from("ti_account_deletion_requests").select("id,requested_at,purge_after,status,cancelled_at,executed_at").eq("user_id", user.id).maybeSingle()
  if (result.error) return NextResponse.json({ error: "Account deletion scheduling is unavailable" }, { status: 503 })
  return NextResponse.json({ request: result.data || null })
}

export async function POST() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Authentication is required" }, { status: 401 })
  const existing = await supabase.from("ti_account_deletion_requests").select("id,requested_at,purge_after,status,cancelled_at,executed_at").eq("user_id", user.id).maybeSingle()
  if (existing.error) return NextResponse.json({ error: "Unable to load account deletion status" }, { status: 503 })
  if (existing.data?.status === "scheduled") return NextResponse.json({ request: existing.data }, { status: 200 })
  const inserted = await supabase.from("ti_account_deletion_requests").insert({ user_id: user.id }).select("id,requested_at,purge_after,status,cancelled_at,executed_at").single()
  if (inserted.error || !inserted.data) return NextResponse.json({ error: "Unable to schedule account deletion" }, { status: 500 })
  return NextResponse.json({ request: inserted.data }, { status: 201 })
}

export async function DELETE() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Authentication is required" }, { status: 401 })
  const updated = await supabase.from("ti_account_deletion_requests").update({ status: "cancelled", cancelled_at: new Date().toISOString() }).eq("user_id", user.id).eq("status", "scheduled").select("id,requested_at,purge_after,status,cancelled_at,executed_at").maybeSingle()
  if (updated.error) return NextResponse.json({ error: "Unable to cancel account deletion" }, { status: 500 })
  if (!updated.data) return NextResponse.json({ error: "No scheduled account deletion was found" }, { status: 404 })
  return NextResponse.json({ request: updated.data })
}
