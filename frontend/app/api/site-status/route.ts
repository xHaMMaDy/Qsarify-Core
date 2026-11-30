import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

// Public endpoint — returns maintenance, announcements, and module states
// Cached for 30 seconds to reduce DB load
export async function GET() {
  try {
    const supabase = await createClient()

    const { data, error } = await supabase
      .from("site_settings")
      .select("key, value")
      .in("key", ["maintenance_mode", "modules", "announcements"])

    if (error) {
      // If table doesn't exist yet, return safe defaults
      return NextResponse.json({
        maintenance: { enabled: false, message: "" },
        modules: { data_collection: true, model_bench: true, model_playground: true, ad_predict: true },
        announcements: { enabled: false, message: "", type: "info", dismissible: true },
      }, {
        headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" },
      })
    }

    const settings: Record<string, any> = {}
    for (const row of data || []) {
      settings[row.key] = row.value
    }

    return NextResponse.json({
      maintenance: settings.maintenance_mode || { enabled: false, message: "" },
      modules: settings.modules || { data_collection: true, model_bench: true, model_playground: true, ad_predict: true },
      announcements: settings.announcements || { enabled: false, message: "", type: "info", dismissible: true },
    }, {
      headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" },
    })
  } catch (error) {
    console.error("[Site Status] Error:", error)
    return NextResponse.json({
      maintenance: { enabled: false, message: "" },
      modules: { data_collection: true, model_bench: true, model_playground: true, ad_predict: true },
      announcements: { enabled: false, message: "", type: "info", dismissible: true },
    })
  }
}
