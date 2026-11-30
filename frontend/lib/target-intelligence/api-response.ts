import { NextResponse } from "next/server"

export type ApiErrorDetails = Record<string, unknown>

export function requestId() {
  return crypto.randomUUID()
}

export function apiError(
  error: string,
  status: number,
  code: string,
  currentRequestId = requestId(),
  details?: ApiErrorDetails,
) {
  return NextResponse.json(
    { error, code, request_id: currentRequestId, ...(details ? { details } : {}) },
    { status, headers: { "X-Request-Id": currentRequestId } },
  )
}

export function apiOk<T extends Record<string, unknown>>(
  body: T,
  status = 200,
  currentRequestId = requestId(),
) {
  return NextResponse.json(
    { ...body, request_id: currentRequestId },
    { status, headers: { "X-Request-Id": currentRequestId } },
  )
}

