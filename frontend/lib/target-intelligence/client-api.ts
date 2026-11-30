export class ApiRequestError extends Error {
  status: number
  code: string
  requestId?: string
  details?: Record<string, unknown>

  constructor(message: string, status: number, code: string, requestId?: string, details?: Record<string, unknown>) {
    super(message)
    this.name = "ApiRequestError"
    this.status = status
    this.code = code
    this.requestId = requestId
    this.details = details
  }
}

export async function fetchJson<T>(input: RequestInfo | URL, init?: RequestInit): Promise<T> {
  const response = await fetch(input, init)
  const contentType = response.headers.get("content-type") || ""
  const requestId = response.headers.get("x-request-id") || undefined
  let payload: Record<string, unknown> = {}

  if (contentType.includes("application/json")) {
    payload = await response.json().catch(() => ({})) as Record<string, unknown>
  } else {
    const text = await response.text().catch(() => "")
    if (!response.ok) {
      throw new ApiRequestError(
        "The server returned an invalid response. Please retry; if it continues, share the request ID with support.",
        response.status,
        "invalid_server_response",
        requestId,
        text ? { response_preview: text.slice(0, 120) } : undefined,
      )
    }
    throw new ApiRequestError("The server response was not JSON", response.status, "invalid_server_response", requestId)
  }

  if (!response.ok) {
    throw new ApiRequestError(
      typeof payload.error === "string" ? payload.error : "The request could not be completed",
      response.status,
      typeof payload.code === "string" ? payload.code : "request_failed",
      typeof payload.request_id === "string" ? payload.request_id : requestId,
      payload.details && typeof payload.details === "object" ? payload.details as Record<string, unknown> : undefined,
    )
  }
  return payload as T
}

