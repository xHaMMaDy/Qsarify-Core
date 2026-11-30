import { NextResponse } from "next/server"

export async function GET() {
  return NextResponse.json(
    {
      error: "Deprecated tuning status endpoint",
      code: "use_flask_task_status",
      message: "Use /api/training/task-status/:taskId for backend-owned tuning tasks.",
    },
    { status: 410 },
  )
}
