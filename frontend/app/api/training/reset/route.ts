import { type NextRequest, NextResponse } from "next/server"

export async function POST(request: NextRequest) {
  try {
    // ModelBench currently keeps its working state in the browser. There is
    // no server-side training-session store to clear, so report that boundary
    // explicitly instead of claiming that server models were deleted.
    return NextResponse.json({
      message: "Client training session reset acknowledged.",
      serverCleanup: false,
    })
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 })
  }
}
