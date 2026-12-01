export async function readComputeError(response: Response): Promise<string> {
  const payload = await response.json().catch(() => null)
  if (response.status === 429) {
    const seconds = Number(response.headers.get("retry-after"))
    if (seconds > 0 && seconds < 60) {
      return `Too many requests. Try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`
    }
    const minutes = Math.ceil(seconds / 60)
    return minutes > 0
      ? `Too many requests. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`
      : "Too many requests. Try again after the rate limit resets."
  }
  if (response.status >= 500) {
    return "The service could not complete the request. Please try again."
  }
  if (typeof payload?.error === "string" && payload.error.trim()) {
    return payload.error
  }
  return `The request failed (HTTP ${response.status}). Check your input and try again.`
}

export function computeErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && !(error instanceof TypeError || error instanceof SyntaxError)
    ? error.message
    : fallback
}
