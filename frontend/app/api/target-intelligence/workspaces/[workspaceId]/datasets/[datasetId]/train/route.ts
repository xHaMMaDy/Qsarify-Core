import { NextResponse } from "next/server"

export const dynamic = "force-dynamic"

/**
 * Tombstone for the retired synchronous training path. Durable training runs
 * are the only supported route; artifact paths never enter browser responses.
 */
export async function POST() {
  return NextResponse.json({ error: "The synchronous training endpoint is retired; create a durable training run instead.", code: "legacy_training_disabled" }, { status: 410 })
}
