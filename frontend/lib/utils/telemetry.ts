const SENSITIVE_KEY_PARTS = [
  "password",
  "token",
  "secret",
  "authorization",
  "cookie",
  "api_key",
  "apikey",
  "access_key",
  "refresh_token",
  "file_data",
  "model_data",
  "training_data",
  "smiles",
]

export function isSensitiveTelemetryKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[-\s]/g, "_")
  return SENSITIVE_KEY_PARTS.some((part) => normalized.includes(part))
}

export function sanitizeTelemetryText(value: string, maxLength = 500): string {
  if (value.length <= maxLength) return value
  return `${value.slice(0, maxLength)}…`
}

export function sanitizeTelemetryValue(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) return value
  if (typeof value === "string") return sanitizeTelemetryText(value)
  if (typeof value === "number" || typeof value === "boolean") return value
  if (depth > 3) return "[Truncated]"
  if (value instanceof Error) {
    return {
      name: sanitizeTelemetryText(value.name),
      message: sanitizeTelemetryText(value.message),
      stack: value.stack ? sanitizeTelemetryText(value.stack, 1000) : undefined,
    }
  }
  if (typeof value !== "object") return `[${typeof value}]`
  if (seen.has(value)) return "[Circular]"
  seen.add(value)

  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeTelemetryValue(item, depth + 1, seen))
  }

  const result: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value).slice(0, 40)) {
    result[key] = isSensitiveTelemetryKey(key)
      ? "[Redacted]"
      : sanitizeTelemetryValue(item, depth + 1, seen)
  }
  return result
}

export function sanitizeTelemetryUrl(value?: string): string | undefined {
  if (!value) return value
  try {
    const parsed = new URL(value, "http://localhost")
    return parsed.origin === "http://localhost" ? parsed.pathname : `${parsed.origin}${parsed.pathname}`
  } catch {
    return sanitizeTelemetryText(value, 300).split("?")[0].split("#")[0]
  }
}
