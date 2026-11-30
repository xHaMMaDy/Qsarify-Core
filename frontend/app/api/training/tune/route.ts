import { NextResponse } from "next/server"

/**
 * The historical endpoint returned randomly generated tuning metrics. Tuning
 * is now exposed through /api/training/tune-hyperparameters, which proxies to
 * the Flask implementation and returns results from an actual run.
 */
export async function POST() {
  return NextResponse.json(
    {
      error: "Deprecated tuning endpoint",
      code: "use_tune_hyperparameters",
      message: "Use /api/training/tune-hyperparameters for real backend tuning.",
    },
    { status: 410 },
  )
}
