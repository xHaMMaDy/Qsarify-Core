import { NextResponse } from "next/server"

export async function GET() {
  return NextResponse.json(
    {
      code: "training_status_not_implemented",
      message: "Training status is exposed through the task-status endpoints.",
    },
    { status: 410 },
  )
}
