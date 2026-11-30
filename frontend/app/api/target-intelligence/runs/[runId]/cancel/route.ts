import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

export async function POST(_request: Request, { params }: { params: Promise<{ runId: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { data, error } = await supabase
    .from("ti_runs")
    .update({ status: "cancelled", progress_stage: "cancelled", cancelled_at: new Date().toISOString() })
    .eq("id", (await params).runId)
    .eq("user_id", user.id)
    .in("status", ["created", "validating", "retrieving", "normalizing", "scoring", "generating_report"])
    .select("id, status, progress_stage, cancelled_at")
    .maybeSingle()
  if (error) return NextResponse.json({ error: "Unable to cancel run" }, { status: 500 })
  if (!data) return NextResponse.json({ error: "Run not found or already terminal" }, { status: 409 })
  return NextResponse.json({ run: data })
}
