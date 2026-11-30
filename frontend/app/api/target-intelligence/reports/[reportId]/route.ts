import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

function validId(value: string) {
  return /^[0-9a-f-]{36}$/i.test(value)
}

export async function GET(_request: Request, { params }: { params: Promise<{ reportId: string }> }) {
  if (!validId((await params).reportId)) return NextResponse.json({ error: "Invalid report ID" }, { status: 400 })
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data, error } = await supabase
    .from("ti_reports")
    .select("id, run_id, report_version, report, created_at, updated_at")
    .eq("id", (await params).reportId)
    .eq("user_id", user.id)
    .maybeSingle()
  if (error) return NextResponse.json({ error: "Unable to load report" }, { status: 500 })
  if (!data) return NextResponse.json({ error: "Report not found" }, { status: 404 })
  return NextResponse.json({ report: data })
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ reportId: string }> }) {
  if (!validId((await params).reportId)) return NextResponse.json({ error: "Invalid report ID" }, { status: 400 })
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { error } = await supabase.from("ti_reports").delete().eq("id", (await params).reportId).eq("user_id", user.id)
  if (error) return NextResponse.json({ error: "Unable to delete report" }, { status: 500 })
  return new Response(null, { status: 204 })
}
