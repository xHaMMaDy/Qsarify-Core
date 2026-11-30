import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { isAdmin } from "@/lib/admin/admin-utils"
import { createClient as createSupabaseClient } from "@supabase/supabase-js"

const VALID_KEYS = [
  "maintenance_mode",
  "modules",
  "registration",
  "announcements",
  "rate_limits",
  "notifications",
]

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || ""
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || ""
  if (url && key) return createSupabaseClient(url, key)
  return null
}

export async function GET() {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const adminCheck = await isAdmin(user.id)
    if (!adminCheck) {
      return NextResponse.json({ error: "Admin access required" }, { status: 403 })
    }

    const { data, error } = await supabase
      .from("site_settings")
      .select("key, value, updated_at")

    if (error) {
      console.error("[Admin Settings] GET error:", error)
      return NextResponse.json({ error: "Failed to fetch settings" }, { status: 500 })
    }

    const settings: Record<string, any> = {}
    for (const row of data || []) {
      settings[row.key] = row.value
    }

    return NextResponse.json({ settings })
  } catch (error) {
    console.error("[Admin Settings] GET error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function PUT(request: Request) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const adminCheck = await isAdmin(user.id)
    if (!adminCheck) {
      return NextResponse.json({ error: "Admin access required" }, { status: 403 })
    }

    const body = await request.json()
    const { key, value } = body

    if (!key || !VALID_KEYS.includes(key)) {
      return NextResponse.json({ error: `Invalid key. Valid keys: ${VALID_KEYS.join(", ")}` }, { status: 400 })
    }

    if (value === undefined || value === null) {
      return NextResponse.json({ error: "Value is required" }, { status: 400 })
    }

    // Use service role client for writes to bypass RLS if needed
    const client = getServiceClient() || supabase

    const { error } = await client
      .from("site_settings")
      .upsert(
        { key, value, updated_by: user.id, updated_at: new Date().toISOString() },
        { onConflict: "key" }
      )

    if (error) {
      console.error("[Admin Settings] PUT error:", error)
      return NextResponse.json({ error: "Failed to save setting" }, { status: 500 })
    }

    return NextResponse.json({ success: true, key, value })
  } catch (error) {
    console.error("[Admin Settings] PUT error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
