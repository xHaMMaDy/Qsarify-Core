import { type NextRequest, NextResponse } from "next/server"
import { flaskJsonResponse, getFlaskUrl, getFlaskHeaders } from "@/lib/flask-proxy"

// Proxy hyperparameter tuning requests to the Flask backend so that real tuning is executed
export async function POST(request: NextRequest) {
  try {
    // Read JSON body from the incoming request
    const body = await request.json().catch(() => null)
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Request body must contain a JSON object." }, { status: 400 })
    }

    // Accept the existing single-selection control only with its exact model identity.
    if (body.model_names !== undefined) {
      if (!Array.isArray(body.model_names) || body.model_names.length !== 1 || body.model_names[0] !== body.model_name) {
        return NextResponse.json({ error: "Specify exactly the reserved model." }, { status: 400 })
      }
      delete body.model_names
    }

    const headers = await getFlaskHeaders(request, "application/json")
    const flaskResponse = await fetch(getFlaskUrl("/api/training/tune-hyperparameters"), {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    })

    return flaskJsonResponse(flaskResponse)
  } catch (error) {
    console.error("Error proxying tune-hyperparameters request to Flask:", error)
    return NextResponse.json({ error: "Tuning service unavailable" }, { status: 503 })
  }
}
