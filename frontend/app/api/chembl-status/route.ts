import { NextResponse } from "next/server"
import { getFlaskUrl } from "@/lib/flask-proxy"

export async function GET() {
  try {
    const response = await fetch(getFlaskUrl("/api/chembl-status"), {
      headers: { "Content-Type": "application/json" },
    })

    if (!response.ok) {
      return NextResponse.json(
        { status: "unavailable", source: "unknown", progress: null },
        { status: 200 }
      )
    }

    const data = await response.json()
    return NextResponse.json(data)
  } catch {
    return NextResponse.json(
      { status: "unavailable", source: "unknown", progress: null },
      { status: 200 }
    )
  }
}
