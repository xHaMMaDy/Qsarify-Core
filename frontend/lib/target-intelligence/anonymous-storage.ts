"use client"

const INDEX_COOKIE = "qsarify_ti_guest_reports"
const REPORT_KEY_PREFIX = "qsarify_ti_guest_report_"
const MAX_SAVED_REPORTS = 10
const MAX_AGE_SECONDS = 90 * 24 * 60 * 60

function readIndex(): string[] {
  if (typeof document === "undefined") return []
  const entry = document.cookie.split("; ").find((item) => item.startsWith(`${INDEX_COOKIE}=`))
  if (!entry) return []
  try {
    const value = JSON.parse(decodeURIComponent(entry.slice(INDEX_COOKIE.length + 1)))
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : []
  } catch {
    return []
  }
}

function writeIndex(ids: string[]) {
  document.cookie = `${INDEX_COOKIE}=${encodeURIComponent(JSON.stringify(ids))}; Path=/; Max-Age=${MAX_AGE_SECONDS}; SameSite=Lax`
}

function createId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID()
  return `guest-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

/** Save an anonymous report locally; cookies store only the opaque index. */
export function saveAnonymousReport(report: unknown) {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new Error("Anonymous reports can only be saved in a browser")
  }
  const id = createId()
  localStorage.setItem(`${REPORT_KEY_PREFIX}${id}`, JSON.stringify({ id, saved_at: new Date().toISOString(), report }))
  const ids = [...readIndex().filter((existing) => existing !== id), id].slice(-MAX_SAVED_REPORTS)
  writeIndex(ids)
  return id
}

export function loadAnonymousReport(id: string) {
  if (typeof window === "undefined") return null
  const raw = localStorage.getItem(`${REPORT_KEY_PREFIX}${id}`)
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}
