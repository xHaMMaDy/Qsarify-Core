import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

function validId(value: string) {
  return /^[0-9a-f-]{36}$/i.test(value)
}

export async function GET(_request: Request, { params }: { params: Promise<{ runId: string }> }) {
  if (!validId((await params).runId)) return NextResponse.json({ error: "Invalid run ID" }, { status: 400 })
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data, error } = await supabase
    .from("ti_runs")
    .select("id, question, status, progress_stage, progress_percent, warnings, upload_ids, expires_at, created_at, updated_at")
    .eq("id", (await params).runId)
    .eq("user_id", user.id)
    .maybeSingle()
  if (error) return NextResponse.json({ error: "Unable to load run" }, { status: 500 })
  if (!data) return NextResponse.json({ error: "Run not found" }, { status: 404 })
  return NextResponse.json({ run: data })
}
